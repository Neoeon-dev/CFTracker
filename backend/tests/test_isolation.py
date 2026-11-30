from .conftest import days_ago


def setup_handle(cf, handle, n, contest_base):
    cf.add_user(handle, rating=1300)
    for i in range(n):
        cf.add_sub(handle, contest_base + i, contest_base + i, "A", rating=1000, tags=["math"], when=days_ago(1))


def test_each_account_sees_only_its_own_data(make_account, cf):
    setup_handle(cf, "alice_cf", 5, 1000)
    setup_handle(cf, "bob_cf", 2, 2000)
    alice, bob = make_account(), make_account()
    assert alice.put("/api/me/handle", json={"handle": "alice_cf"}).status_code == 200
    assert bob.put("/api/me/handle", json={"handle": "bob_cf"}).status_code == 200
    assert alice.post("/api/me/sync").status_code == 200
    assert bob.post("/api/me/sync").status_code == 200

    a = alice.get("/api/me/dashboard").json()["progression"]
    b = bob.get("/api/me/dashboard").json()["progression"]
    assert (a["total_solved"], b["total_solved"]) == (5, 2)
    assert {s["contest_id"] for s in bob.get("/api/me/submissions").json()["items"]} == {2000, 2001}


def test_settings_changes_are_scoped_to_caller(make_account, cf):
    alice, bob = make_account(), make_account()
    alice.patch("/api/me", json={"daily_goal": 7, "timezone": "Asia/Kolkata"})
    assert bob.get("/api/me").json()["daily_goal"] == 3
    assert alice.get("/api/me").json()["timezone"] == "Asia/Kolkata"


def test_no_handle_parameter_routes_exist(client):
    # v1 exposed /api/users/{handle}/... unauthenticated; those are gone.
    assert client.post("/api/users/anyone/sync").status_code == 404
    assert client.get("/api/users/anyone/game").status_code == 404


def test_verified_handle_cannot_be_claimed_by_another_account(make_account, cf):
    cf.add_user("tourist_like")
    alice, mallory = make_account(), make_account()
    alice.put("/api/me/handle", json={"handle": "tourist_like"})
    start = alice.post("/api/me/handle/verification").json()
    assert start["status"] == "pending"
    cf.add_sub("tourist_like", 999, start["contest_id"], start["problem_index"], verdict="COMPILATION_ERROR")
    assert alice.post("/api/me/handle/verification/check").json()["status"] == "verified"
    assert alice.get("/api/me").json()["identity"]["verified"] is True

    r = mallory.put("/api/me/handle", json={"handle": "TOURIST_LIKE"})
    assert r.status_code == 409 and r.json()["code"] == "handle_claimed"


def test_verification_requires_matching_compilation_error(make_account, cf):
    cf.add_user("someone")
    acct = make_account()
    acct.put("/api/me/handle", json={"handle": "someone"})
    start = acct.post("/api/me/handle/verification").json()
    # an accepted submission to the right problem does not count
    cf.add_sub("someone", 5, start["contest_id"], start["problem_index"], verdict="OK")
    # a compilation error on another problem does not count
    cf.add_sub("someone", 6, 9999, "Z", verdict="COMPILATION_ERROR")
    assert acct.post("/api/me/handle/verification/check").json()["status"] == "pending"
    # a compilation error from before verification started does not count
    cf.add_sub("someone", 7, start["contest_id"], start["problem_index"], verdict="COMPILATION_ERROR", when=days_ago(1))
    assert acct.post("/api/me/handle/verification/check").json()["status"] == "pending"


def test_unverified_link_is_reported_as_unverified(make_account, cf):
    cf.add_user("public_handle")
    acct = make_account()
    identity = acct.put("/api/me/handle", json={"handle": "public_handle"}).json()["identity"]
    assert identity["handle"] == "public_handle" and identity["verified"] is False


def test_onboarding_requires_handle(make_account, cf):
    acct = make_account()
    r = acct.patch("/api/me", json={"complete_onboarding": True})
    assert r.status_code == 400 and r.json()["code"] == "handle_required"
    cf.add_user("x_handle")
    acct.put("/api/me/handle", json={"handle": "x_handle"})
    assert acct.patch("/api/me", json={"complete_onboarding": True}).json()["onboarded"] is True
