import os
import time
import uuid
from datetime import datetime, timedelta, timezone

import psycopg
import pytest

from . import pg

# --- database bootstrap (must run before the app is imported) -----------------
_admin_url = os.environ.get("TEST_DATABASE_URL") or pg.start_cluster()
if os.environ.get("TEST_DATABASE_URL"):
    DB_URL = _admin_url
else:
    DB_URL = pg.create_database(_admin_url, "cfquest_test")
with psycopg.connect(DB_URL, autocommit=True) as _conn:
    pg.apply_legacy_schema(_conn)
    pg.apply_migrations(_conn)

os.environ["DATABASE_URL"] = DB_URL.replace("postgresql://", "postgresql+psycopg://", 1)
os.environ["SUPABASE_JWT_SECRET"] = "test-secret-test-secret-test-secret-123"
os.environ["SUPABASE_URL"] = ""
os.environ["SYNC_COOLDOWN_SECONDS"] = "60"
os.environ["LOG_LEVEL"] = "WARNING"

import jwt  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.codeforces import CodeforcesClient, CodeforcesError, get_codeforces  # noqa: E402
from app.main import app  # noqa: E402
from app.ratelimit import limiter  # noqa: E402

PG_ADMIN_URL = _admin_url
TABLES = "submissions, rating_changes, profiles, users, problems, challenges, system_state"


class FakeCodeforces(CodeforcesClient):
    """In-memory Codeforces. Tests register handles, submissions and failures."""

    def __init__(self):
        super().__init__(pace=False, retries=0)
        self.users: dict[str, dict] = {}
        self.subs: dict[str, list[dict]] = {}
        self.ratings: dict[str, list[dict]] = {}
        self.problems: list[dict] = []
        self.stats: list[dict] = []
        self.fail: Exception | None = None
        self.calls: list[str] = []

    def add_user(self, handle, rating=None, max_rating=None):
        self.users[handle.lower()] = {"handle": handle, "rating": rating, "maxRating": max_rating,
                                      "rank": "pupil" if rating else None, "titlePhoto": None}
        self.subs.setdefault(handle.lower(), [])
        self.ratings.setdefault(handle.lower(), [])

    def add_sub(self, handle, sub_id, contest, index, verdict="OK", rating=None, tags=(), when=None):
        when = when or datetime.now(timezone.utc)
        self.subs[handle.lower()].insert(0, {
            "id": sub_id, "creationTimeSeconds": int(when.timestamp()), "verdict": verdict, "programmingLanguage": "C++",
            "problem": {"contestId": contest, "index": index, "name": f"P{contest}{index}", "rating": rating, "tags": list(tags)},
        })
        self.subs[handle.lower()].sort(key=lambda s: -s["id"])

    async def _get(self, method, params):
        self.calls.append(method)
        if self.fail:
            raise self.fail
        if method == "problemset.problems":
            return {"problems": self.problems, "problemStatistics": self.stats}
        key = (params.get("handle") or params.get("handles") or "").lower()
        if key not in self.users:
            raise CodeforcesError(f"User with handle {key} not found")
        if method == "user.info":
            return [self.users[key]]
        if method == "user.rating":
            return self.ratings[key]
        if method == "user.status":
            start, count = params["from"], params["count"]
            return self.subs[key][start - 1:start - 1 + count]
        raise AssertionError(method)


@pytest.fixture
def cf():
    fake = FakeCodeforces()
    app.dependency_overrides[get_codeforces] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_codeforces, None)


@pytest.fixture(autouse=True)
def clean_db():
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute(f"truncate {TABLES}, auth.users cascade")
    limiter.reset()
    yield


@pytest.fixture
def client(cf):
    with TestClient(app) as c:
        yield c


def make_token(user_id, *, email=None, secret=None, expires_in=3600, aud="authenticated", **extra):
    now = int(time.time())
    payload = {"sub": str(user_id), "aud": aud, "exp": now + expires_in, "iat": now, "role": "authenticated", **extra}
    if email:
        payload["email"] = email
    return jwt.encode(payload, secret or os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256")


class Account:
    def __init__(self, client, *, role="user", email=None):
        self.id = uuid.uuid4()
        self.email = email or f"{self.id.hex[:8]}@example.com"
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute("insert into auth.users (id, email) values (%s, %s)", (self.id, self.email))
        self.client = client
        self.headers = {"Authorization": f"Bearer {make_token(self.id, email=self.email)}"}
        self.get("/api/me")  # creates the profile
        if role != "user":
            with psycopg.connect(DB_URL, autocommit=True) as conn:
                conn.execute("update profiles set role = %s where id = %s", (role, self.id))

    def get(self, path, **kw):
        return self.client.get(path, headers=self.headers, **kw)

    def post(self, path, **kw):
        return self.client.post(path, headers=self.headers, **kw)

    def put(self, path, **kw):
        return self.client.put(path, headers=self.headers, **kw)

    def patch(self, path, **kw):
        return self.client.patch(path, headers=self.headers, **kw)

    def delete(self, path, **kw):
        return self.client.delete(path, headers=self.headers, **kw)


@pytest.fixture
def make_account(client):
    return lambda **kw: Account(client, **kw)


def sql(query, *params):
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        cur = conn.execute(query, params or None)
        return cur.fetchall() if cur.description else None


def days_ago(n, hour=12):
    return (datetime.now(timezone.utc) - timedelta(days=n)).replace(hour=hour, minute=0, second=0, microsecond=0)
