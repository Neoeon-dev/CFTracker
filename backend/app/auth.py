"""Authentication (Supabase access tokens) and authorization helpers.

Every protected route resolves the caller from a verified token. Routes never
take a user id or handle from the client for "whose data is this" decisions:
ownership always comes from the token's `sub` claim.
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .errors import Forbidden, Unauthorized
from .models import Profile

log = logging.getLogger("cfquest.auth")

ASYMMETRIC_ALGS = ["RS256", "ES256", "EdDSA"]


@dataclass(frozen=True)
class TokenClaims:
    user_id: UUID
    email: str | None


@lru_cache(maxsize=1)
def _jwks_client() -> jwt.PyJWKClient:
    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=3600)


def decode_token(token: str) -> TokenClaims:
    try:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg")
        options = {"require": ["exp", "sub"]}
        if alg == "HS256":
            if not settings.supabase_jwt_secret:
                raise Unauthorized("This server is not configured for HS256 tokens.")
            claims = jwt.decode(token, settings.supabase_jwt_secret, algorithms=["HS256"],
                                audience=settings.supabase_jwt_audience, options=options)
        elif alg in ASYMMETRIC_ALGS:
            if not settings.supabase_url:
                raise Unauthorized("This server is not configured for Supabase signing keys.")
            key = _jwks_client().get_signing_key_from_jwt(token)
            claims = jwt.decode(token, key.key, algorithms=ASYMMETRIC_ALGS,
                                audience=settings.supabase_jwt_audience, options=options)
        else:
            raise Unauthorized("Unsupported token algorithm.")
    except jwt.ExpiredSignatureError as exc:
        raise Unauthorized("Your session has expired. Please sign in again.", code="token_expired") from exc
    except jwt.PyJWKClientError as exc:
        log.warning("jwks lookup failed", extra={"fields": {"error": str(exc)}})
        raise Unauthorized("Could not verify your session.") from exc
    except jwt.InvalidTokenError as exc:
        raise Unauthorized("Invalid session token.") from exc

    if claims.get("role") not in (None, "authenticated"):
        raise Unauthorized("Token is not a user session.")
    try:
        user_id = UUID(str(claims["sub"]))
    except ValueError as exc:
        raise Unauthorized("Invalid session token.") from exc
    return TokenClaims(user_id=user_id, email=claims.get("email"))


def current_claims(authorization: str | None = Header(default=None)) -> TokenClaims:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise Unauthorized("Sign in to continue.")
    return decode_token(authorization.split(" ", 1)[1].strip())


def current_account(claims: TokenClaims = Depends(current_claims), db: Session = Depends(get_db)) -> Profile:
    """The caller's profile, created on first contact (onboarding fills it in)."""
    profile = db.get(Profile, claims.user_id)
    if profile is None:
        db.execute(
            pg_insert(Profile)
            .values(id=claims.user_id, email=claims.email)
            .on_conflict_do_nothing(index_elements=[Profile.id])
        )
        db.commit()
        profile = db.scalar(select(Profile).where(Profile.id == claims.user_id))
        log.info("profile created", extra={"fields": {"account": str(claims.user_id)}})
    elif claims.email and profile.email != claims.email:
        profile.email = claims.email
        profile.updated_at = datetime.now(timezone.utc)
        db.commit()
    assert profile is not None
    return profile


def require_admin(account: Profile = Depends(current_account)) -> Profile:
    if account.role != "admin":
        raise Forbidden("Administrator access required.")
    return account
