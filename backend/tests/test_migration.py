"""Migration 002 against a database in the v1 (pre-accounts) shape."""

import psycopg

from . import pg
from .conftest import PG_ADMIN_URL


def test_migration_preserves_legacy_data_and_is_idempotent():
    url = pg.create_database(PG_ADMIN_URL, "cfquest_migration_test")
    with psycopg.connect(url, autocommit=True) as conn:
        pg.apply_legacy_schema(conn)
        uid = conn.execute("insert into users (cf_handle) values ('Legacy') returning id").fetchone()[0]
        pid = conn.execute("insert into problems (contest_id, problem_index, name, rating) values (1, 'A', 'x', 800) returning id").fetchone()[0]
        conn.execute("insert into submissions (id, user_id, problem_id, contest_id, problem_index, verdict, submitted_at, handle) "
                     "values (1, %s, %s, 1, 'A', 'OK', now(), 'Legacy')", (uid, pid))
        conn.execute("insert into challenges (slug, title, description, definition) values ('old', 'Old', 'd', '{\"type\":\"solve_count\",\"target\":1}')")

        pg.apply_migrations(conn)
        pg.apply_migrations(conn)  # re-running is safe

        assert conn.execute("select count(*) from submissions").fetchone()[0] == 1
        row = conn.execute("select cf_handle, sync_status, history_complete from users").fetchone()
        assert row == ("Legacy", "idle", False)  # next sync backfills full history
        # legacy identities are never assigned to an account
        assert conn.execute("select count(*) from profiles").fetchone()[0] == 0
        assert conn.execute("select is_template, active from challenges").fetchone() == (False, True)
        # RLS on for every table
        rls = dict(conn.execute("select relname, relrowsecurity from pg_class where relname in "
                                "('users','problems','submissions','challenges','profiles','rating_changes','system_state')").fetchall())
        assert all(rls.values()) and len(rls) == 7


def test_rls_limits_profiles_to_owner():
    url = pg.create_database(PG_ADMIN_URL, "cfquest_rls_test")
    with psycopg.connect(url, autocommit=True) as conn:
        pg.apply_legacy_schema(conn)
        pg.apply_migrations(conn)
        a, b = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
        for u in (a, b):
            conn.execute("insert into auth.users (id) values (%s)", (u,))
            conn.execute("insert into profiles (id) values (%s)", (u,))
        conn.execute("grant usage on schema public, auth to authenticated; grant select on public.profiles to authenticated;"
                     "grant select on public.submissions to authenticated; grant execute on function auth.uid() to authenticated")
        with conn.transaction():
            conn.execute("set local role authenticated")
            conn.execute(f"set local request.jwt.claim.sub = '{a}'")
            assert [str(r[0]) for r in conn.execute("select id from profiles").fetchall()] == [a]
            assert conn.execute("select count(*) from submissions").fetchone()[0] == 0  # no policy = no access
            try:
                conn.execute("update profiles set role = 'admin' where id = %s", (a,))
                raised = False
            except psycopg.errors.InsufficientPrivilege:
                raised = True
            assert raised
