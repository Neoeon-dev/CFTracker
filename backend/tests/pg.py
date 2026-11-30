"""Test database bootstrap.

Uses TEST_DATABASE_URL if set (it must point at a disposable database: tests
TRUNCATE tables). Otherwise starts a throwaway PostgreSQL cluster in a temp dir
using the local `initdb`/`pg_ctl` binaries.
"""

import atexit
import os
import re
import shutil
import socket
import subprocess
import tempfile
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SUPABASE = ROOT / "supabase"

# Minimal stand-ins for objects Supabase provides.
SUPABASE_STUBS = """
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
"""


def _find(binary: str) -> str | None:
    found = shutil.which(binary)
    if found:
        return found
    for base in sorted(Path("/usr/lib/postgresql").glob("*/bin"), reverse=True) + sorted(Path("/usr").glob("pgsql-*/bin"), reverse=True):
        if (base / binary).exists():
            return str(base / binary)
    return None


def start_cluster() -> str:
    initdb, pg_ctl = _find("initdb"), _find("pg_ctl")
    if not initdb or not pg_ctl:
        raise RuntimeError("Set TEST_DATABASE_URL or install PostgreSQL (initdb/pg_ctl) to run the tests.")
    tmp = tempfile.mkdtemp(prefix="cfquest-pg-")
    data = os.path.join(tmp, "data")
    subprocess.run([initdb, "-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8"], check=True, capture_output=True)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    subprocess.run([pg_ctl, "-D", data, "-o", f"-p {port} -k {tmp} -c listen_addresses=127.0.0.1 -c fsync=off",
                    "-l", os.path.join(tmp, "log"), "-w", "start"], check=True, capture_output=True)

    def stop():
        subprocess.run([pg_ctl, "-D", data, "-m", "immediate", "stop"], capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)

    atexit.register(stop)
    return f"postgresql://postgres@127.0.0.1:{port}/postgres"


def sql_file(path: Path) -> str:
    # Supabase ships pgcrypto; gen_random_uuid() is built into PostgreSQL 13+.
    return re.sub(r"create extension[^;]*;", "", path.read_text(), flags=re.I)


def apply_legacy_schema(conn: psycopg.Connection) -> None:
    conn.execute(SUPABASE_STUBS)
    conn.execute(sql_file(SUPABASE / "schema.sql"))
    conn.execute(sql_file(SUPABASE / "challenge_migration.sql"))


def apply_migrations(conn: psycopg.Connection) -> None:
    for path in sorted((SUPABASE / "migrations").glob("*.sql")):
        conn.execute(sql_file(path))


def create_database(admin_url: str, name: str) -> str:
    with psycopg.connect(admin_url, autocommit=True) as conn:
        conn.execute(f'drop database if exists "{name}"')
        conn.execute(f'create database "{name}"')
    return admin_url.rsplit("/", 1)[0] + f"/{name}"
