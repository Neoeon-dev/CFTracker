from datetime import datetime, timezone

from app.codeforces import CodeforcesUnavailable
from app.db import SessionLocal
from app.models import CfIdentity
from app.services import sync as sync_service

from .conftest import days_ago, sql


def linked(make_account, cf, handle="syncer", subs=3):
    cf.add_user(handle, rating=1500, max_rating=1600)
    cf.ratings[handle.lower()] = [{"contestId": 1, "contestName": "Round 1", "rank": 100, "oldRating": 0,
                                   "newRating": 1500, "ratingUpdateTimeSeconds": int(days_ago(20).timestamp())}]
    for i in range(subs):
        cf.add_sub(handle, 100 + i, 500 + i, "A", rating=1200, tags=["dp"], when=days_ago(2))
    acct = make_account()
    acct.put("/api/me/handle", json={"handle": handle})
    return acct


def test_sync_stores_submissions_rating_history_and_profile(make_account, cf):
    acct = linked(make_account, cf)
    r = acct.post("/api/me/sync").json()
    assert r["inserted"] == 3 and r["new_solved"] == 3 and r["contests"] == 1
    identity = acct.get("/api/me").json()["identity"]
    assert identity["rating"] == 1500 and identity["history_complete"] and identity["sync_status"] == "idle"
    assert len(acct.get("/api/me/analytics").json()["rating_history"]) == 1


def test_resync_is_idempotent_and_incremental(make_account, cf):
    acct = linked(make_account, cf)
    acct.post("/api/me/sync")
    sql("update users set last_synced_at = now() - interval '2 hours'")
    cf.add_sub("syncer", 200, 700, "B", rating=1300)
    cf.calls.clear()
    r = acct.post("/api/me/sync").json()
    assert r["inserted"] == 1 and r["fetched"] == 1
    assert sql("select count(*) from submissions")[0][0] == 4


def test_duplicate_submissions_and_resolves_do_not_farm_xp(make_account, cf):
    cf.add_user("farmer")
    for i in range(5):  # same problem accepted five times
        cf.add_sub("farmer", 10 + i, 42, "A", rating=1500, when=days_ago(1))
    acct = make_account()
    acct.put("/api/me/handle", json={"handle": "farmer"})
    acct.post("/api/me/sync")
    sql("update users set history_complete = false, last_synced_at = null")
    acct.post("/api/me/sync")  # full backfill pass over the same data
    assert sql("select count(*) from submissions")[0][0] == 5
    prog = acct.get("/api/me/dashboard").json()["progression"]
    assert prog["total_solved"] == 1
    assert prog["xp_breakdown"]["base"] == 25 + round((1500 - 700) * 0.09)


def test_testing_verdict_is_updated_later(make_account, cf):
    cf.add_user("judge")
    cf.add_sub("judge", 1, 10, "A", verdict="TESTING", rating=900)
    acct = make_account()
    acct.put("/api/me/handle", json={"handle": "judge"})
    acct.post("/api/me/sync")
    cf.subs["judge"][0]["verdict"] = "OK"
    sql("update users set history_complete = false, last_synced_at = null")
    assert acct.post("/api/me/sync").json()["new_solved"] == 1
    assert sql("select verdict from submissions where id = 1")[0][0] == "OK"


def test_cooldown_rate_limits_repeat_syncs(make_account, cf):
    acct = linked(make_account, cf)
    assert acct.post("/api/me/sync").status_code == 200
    r = acct.post("/api/me/sync")
    assert r.status_code == 429 and "Retry-After" in r.headers


def test_concurrent_sync_is_rejected(make_account, cf):
    acct = linked(make_account, cf)
    sql("update users set sync_status = 'running', sync_started_at = now()")
    r = acct.post("/api/me/sync")
    assert r.status_code == 409 and r.json()["code"] == "sync_in_progress"
    # a stale lock (crashed worker) is reclaimed
    sql("update users set sync_started_at = now() - interval '1 hour'")
    assert acct.post("/api/me/sync").status_code == 200


def test_claim_is_exclusive():
    db1, db2 = SessionLocal(), SessionLocal()
    try:
        ident = CfIdentity(cf_handle="race", timezone="UTC", created_at=datetime.now(timezone.utc))
        db1.add(ident)
        db1.commit()
        assert sync_service.claim(db1, ident.id) is True
        assert sync_service.claim(db2, ident.id) is False
    finally:
        db1.close()
        db2.close()


def test_codeforces_outage_returns_502_and_records_failure(make_account, cf):
    acct = linked(make_account, cf)
    cf.fail = CodeforcesUnavailable("Could not reach Codeforces. Please try again shortly.")
    r = acct.post("/api/me/sync")
    assert r.status_code == 502 and r.json()["code"] == "codeforces_unavailable"
    assert sql("select sync_status, sync_error is not null from users")[0] == ("failed", True)
    cf.fail = None
    assert acct.post("/api/me/sync").status_code == 200  # failed syncs are not on cooldown


def test_unknown_handle_is_a_clean_404(make_account, cf):
    acct = make_account()
    r = acct.put("/api/me/handle", json={"handle": "nobody_here"})
    assert r.status_code == 404 and "not found" in r.json()["detail"]


def test_invalid_handle_format_rejected(make_account, cf):
    r = make_account().put("/api/me/handle", json={"handle": "bad handle!"})
    assert r.status_code == 422 and r.json()["code"] == "validation_error"


def test_sync_without_handle(make_account, cf):
    r = make_account().post("/api/me/sync")
    assert r.status_code == 409 and r.json()["code"] == "handle_required"


def test_dashboard_with_problemset_recommendations(make_account, cf):
    cf.problems = [{"contestId": 1800 + i, "index": "A", "name": f"Q{i}", "rating": 800 + (i % 10) * 100,
                    "tags": ["dp"] if i % 2 else ["greedy"]} for i in range(100)]
    cf.stats = [{"contestId": 1800 + i, "index": "A", "solvedCount": 5000 - i} for i in range(100)]
    acct = linked(make_account, cf)
    acct.post("/api/me/sync")
    d = acct.get("/api/me/dashboard").json()
    assert d["recommendations_available"] and d["recommendations"]
    assert all(r["url"].startswith("https://codeforces.com/problemset/problem/") for r in d["recommendations"])
    assert {q["id"] for q in d["daily_quests"]} >= {"daily-goal", "stretch"}
    assert d["progression"]["rank"]["name"] == "Specialist"
    assert d["progression"]["comfort_source"] == "contest_rating"
