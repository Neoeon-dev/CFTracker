import uuid

from .conftest import make_token, sql


def test_requires_bearer_token(client):
    r = client.get("/api/me")
    assert r.status_code == 401 and r.json()["code"] == "unauthorized"


def test_rejects_bad_signature(client):
    token = make_token(uuid.uuid4(), secret="not-the-real-secret-not-the-real-secret")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_rejects_expired_token(client):
    token = make_token(uuid.uuid4(), expires_in=-10)
    r = client.get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401 and r.json()["code"] == "token_expired"


def test_rejects_wrong_audience_and_non_user_roles(client):
    assert client.get("/api/me", headers={"Authorization": f"Bearer {make_token(uuid.uuid4(), aud='other')}"}).status_code == 401
    service = make_token(uuid.uuid4(), role="service_role")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {service}"}).status_code == 401


def test_rejects_unsigned_token(client):
    import jwt
    token = jwt.encode({"sub": str(uuid.uuid4()), "aud": "authenticated", "exp": 9999999999}, key=None, algorithm="none")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_profile_created_on_first_request(make_account):
    acct = make_account()
    body = acct.get("/api/me").json()
    assert body["id"] == str(acct.id) and body["role"] == "user" and not body["onboarded"]
    assert sql("select count(*) from profiles where id = %s", acct.id)[0][0] == 1


def test_users_cannot_escalate_role_via_settings(make_account):
    acct = make_account()
    r = acct.patch("/api/me", json={"role": "admin"})
    assert r.status_code == 422
    assert acct.get("/api/me").json()["role"] == "user"


def test_admin_routes_require_admin_role(make_account):
    user = make_account()
    admin = make_account(role="admin")
    for method, path in [("get", "/api/admin/challenges"), ("get", "/api/admin/health"),
                         ("post", "/api/admin/problemset/refresh")]:
        assert getattr(user, method)(path).status_code == 403
    assert admin.get("/api/admin/challenges").status_code == 200
    assert admin.get("/api/admin/health").json()["database"] is True


def test_old_shared_admin_key_no_longer_works(client):
    r = client.get("/api/admin/challenges", headers={"X-Admin-Key": "change-me"})
    assert r.status_code == 401
