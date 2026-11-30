from .conftest import days_ago

RULE = {"type": "solve_count", "target": 2, "filters": {"min_rating": 1000, "tags_any": ["dp"]}}


def body(**kw):
    return {"slug": "dp-week", "title": "DP week", "description": "Solve 2 dp problems.", "icon": "brain",
            "reward_xp": 300, "definition": RULE, **kw}


def test_admin_challenge_lifecycle(make_account, cf):
    admin = make_account(role="admin")
    r = admin.post("/api/admin/challenges", json=body())
    assert r.status_code == 201
    cid = r.json()["id"]
    assert admin.post("/api/admin/challenges", json=body()).status_code == 409
    assert admin.patch(f"/api/admin/challenges/{cid}", json={"reward_xp": 400}).json()["reward_xp"] == 400
    assert admin.delete(f"/api/admin/challenges/{cid}").json()["active"] is False
    page = admin.get("/api/admin/challenges?limit=1").json()
    assert page["total"] == 1 and len(page["items"]) == 1


def test_challenge_validation(make_account, cf):
    admin = make_account(role="admin")
    bad = body(definition={"type": "solve_count", "target": 1, "filters": {"bogus": 1}})
    assert admin.post("/api/admin/challenges", json=bad).status_code == 422
    assert admin.post("/api/admin/challenges", json=body(slug="Bad Slug")).status_code == 422
    assert admin.post("/api/admin/challenges", json=body(starts_on="2026-12-10", ends_on="2026-12-01")).status_code == 422
    assert admin.patch("/api/admin/challenges/not-a-uuid", json={}).status_code == 422


def test_non_admin_cannot_mutate_challenges(make_account, cf):
    admin, user = make_account(role="admin"), make_account()
    cid = admin.post("/api/admin/challenges", json=body()).json()["id"]
    assert user.post("/api/admin/challenges", json=body(slug="x-y")).status_code == 403
    assert user.patch(f"/api/admin/challenges/{cid}", json={"reward_xp": 5000}).status_code == 403
    assert user.delete(f"/api/admin/challenges/{cid}").status_code == 403


def test_completed_challenge_awards_xp_and_templates_are_hidden(make_account, cf):
    admin = make_account(role="admin")
    admin.post("/api/admin/challenges", json=body())
    admin.post("/api/admin/challenges", json=body(slug="tpl", is_template=True))
    cf.add_user("player")
    for i in range(2):
        cf.add_sub("player", i + 1, 300 + i, "A", rating=1200, tags=["dp"], when=days_ago(1))
    user = make_account()
    user.put("/api/me/handle", json={"handle": "player"})
    user.post("/api/me/sync")
    d = user.get("/api/me/dashboard").json()
    assert [c["slug"] for c in d["challenges"]] == ["dp-week"]
    assert d["challenges"][0]["completed"]
    assert d["progression"]["xp_breakdown"]["challenge"] == 300
