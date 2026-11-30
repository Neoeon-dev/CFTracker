"""Account settings, Codeforces handle linking and ownership verification.

A Codeforces handle is public, so linking one proves nothing. Accounts can link
any existing handle (to track it), shown as "unverified". To verify, the user
submits a solution that fails with COMPILATION_ERROR to a problem we pick, within
a time window; we check their recent submissions via the public API. Only one
account can hold a verified claim on a handle.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..codeforces import CodeforcesClient, CodeforcesError, CodeforcesUnavailable, problem_url
from ..config import settings
from ..errors import AppError, Conflict, UpstreamError
from ..models import CfIdentity, Profile
from ..schemas import AccountOut, IdentityOut, SettingsUpdate, VerificationOut
from .. import repositories as repo

log = logging.getLogger("cfquest.accounts")

# Classic, always-available problems used for the verification submission.
VERIFY_PROBLEMS = [(4, "A"), (1, "A"), (71, "A"), (158, "A"), (231, "A"), (282, "A"), (112, "A"), (263, "A")]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def account_out(db: Session, profile: Profile) -> AccountOut:
    identity = db.get(CfIdentity, profile.cf_user_id) if profile.cf_user_id else None
    return AccountOut(
        id=str(profile.id), email=profile.email, display_name=profile.display_name, role=profile.role,  # type: ignore[arg-type]
        timezone=profile.timezone, target_rating=profile.target_rating, daily_goal=profile.daily_goal,
        theme=profile.theme, onboarded=profile.onboarded_at is not None,  # type: ignore[arg-type]
        identity=None if identity is None else IdentityOut(
            handle=identity.cf_handle, verified=profile.handle_verified, verified_at=profile.handle_verified_at,
            rating=identity.rating, max_rating=identity.max_rating, rank=identity.rank, max_rank=identity.max_rank,
            avatar_url=identity.avatar_url, last_synced_at=identity.last_synced_at, sync_status=identity.sync_status,
            sync_error=identity.sync_error, history_complete=identity.history_complete,
        ),
    )


def update_settings(db: Session, profile: Profile, data: SettingsUpdate) -> None:
    fields = data.model_dump(exclude_unset=True)
    for key in ("display_name", "timezone", "target_rating", "daily_goal", "theme"):
        if key in fields and (fields[key] is not None or key == "display_name"):
            setattr(profile, key, fields[key])
    if data.clear_target_rating:
        profile.target_rating = None
    if data.complete_onboarding:
        if profile.cf_user_id is None:
            raise AppError("Link a Codeforces handle before finishing onboarding.", code="handle_required")
        profile.onboarded_at = profile.onboarded_at or _now()
    profile.updated_at = _now()
    db.commit()


async def link_handle(db: Session, cf: CodeforcesClient, profile: Profile, handle: str) -> None:
    try:
        info = await cf.user_info(handle)
    except CodeforcesUnavailable as exc:
        raise UpstreamError(str(exc)) from exc
    except CodeforcesError as exc:
        raise AppError(str(exc), code="handle_not_found", status_code=404) from exc
    canonical = info.get("handle", handle)

    identity = repo.find_identity_by_handle(db, canonical)
    if identity is None:
        identity = CfIdentity(cf_handle=canonical, timezone=profile.timezone, created_at=_now())
        db.add(identity)
        try:
            db.flush()
        except IntegrityError:  # concurrent link of the same new handle
            db.rollback()
            identity = repo.find_identity_by_handle(db, canonical)
            assert identity is not None
    owner = repo.identity_owner_verified(db, identity.id, exclude=profile.id)
    if owner is not None:
        db.rollback()
        raise Conflict("This handle has already been verified by another account.", code="handle_claimed")

    if profile.cf_user_id != identity.id:
        profile.cf_user_id = identity.id
        profile.handle_verified = False
        profile.handle_verified_at = None
        profile.verify_contest_id = profile.verify_problem_index = profile.verify_started_at = None
    identity.rating = info.get("rating")
    identity.max_rating = info.get("maxRating")
    identity.rank = info.get("rank")
    identity.max_rank = info.get("maxRank")
    identity.avatar_url = info.get("titlePhoto") or info.get("avatar")
    profile.updated_at = _now()
    db.commit()
    log.info("handle linked", extra={"fields": {"account": str(profile.id), "handle": canonical}})


def unlink_handle(db: Session, profile: Profile) -> None:
    profile.cf_user_id = None
    profile.handle_verified = False
    profile.handle_verified_at = None
    profile.verify_contest_id = profile.verify_problem_index = profile.verify_started_at = None
    profile.updated_at = _now()
    db.commit()


def start_verification(db: Session, profile: Profile) -> VerificationOut:
    if profile.cf_user_id is None:
        raise AppError("Link a Codeforces handle first.", code="handle_required")
    if profile.handle_verified:
        return VerificationOut(status="verified", message="Your handle is already verified.")
    digest = hashlib.sha256(f"{profile.id}:{_now().isoformat()}".encode()).digest()
    contest_id, index = VERIFY_PROBLEMS[digest[0] % len(VERIFY_PROBLEMS)]
    profile.verify_contest_id, profile.verify_problem_index = contest_id, index
    profile.verify_started_at = _now()
    db.commit()
    return verification_status(profile)


def verification_status(profile: Profile) -> VerificationOut:
    if profile.handle_verified:
        return VerificationOut(status="verified", message="Your handle is verified.")
    if not profile.verify_started_at or profile.verify_contest_id is None:
        return VerificationOut(status="not_started", message="Start verification to prove you own this handle.")
    expires = profile.verify_started_at + timedelta(minutes=settings.verify_window_minutes)
    status = "expired" if _now() > expires else "pending"
    idx = profile.verify_problem_index or "A"
    return VerificationOut(
        status=status, contest_id=profile.verify_contest_id, problem_index=idx,
        problem_url=problem_url(profile.verify_contest_id, idx), expires_at=expires,
        message=(f"Submit any code that fails to compile to problem {profile.verify_contest_id}{idx}, then check."
                 if status == "pending" else "The verification window expired. Start again."),
    )


async def check_verification(db: Session, cf: CodeforcesClient, profile: Profile) -> VerificationOut:
    status = verification_status(profile)
    if status.status != "pending":
        return status
    identity = db.get(CfIdentity, profile.cf_user_id)
    assert identity is not None and profile.verify_started_at is not None
    try:
        recent = await cf.user_status(identity.cf_handle, 1, 20)
    except CodeforcesUnavailable as exc:
        raise UpstreamError(str(exc)) from exc
    except CodeforcesError as exc:
        raise AppError(str(exc), code="codeforces_rejected") from exc

    started = profile.verify_started_at.timestamp() - 60  # small clock-skew allowance
    found = any(
        s.get("verdict") == "COMPILATION_ERROR"
        and (s.get("problem") or {}).get("contestId") == profile.verify_contest_id
        and (s.get("problem") or {}).get("index") == profile.verify_problem_index
        and s.get("creationTimeSeconds", 0) >= started
        for s in recent
    )
    if not found:
        return status.model_copy(update={"message": "No matching compilation error found yet. Submits can take a minute to appear."})

    if repo.identity_owner_verified(db, identity.id, exclude=profile.id):
        raise Conflict("This handle has already been verified by another account.", code="handle_claimed")
    profile.handle_verified = True
    profile.handle_verified_at = _now()
    profile.verify_contest_id = profile.verify_problem_index = profile.verify_started_at = None
    try:
        db.commit()
    except IntegrityError as exc:  # partial unique index: lost a race with another account
        db.rollback()
        raise Conflict("This handle has already been verified by another account.", code="handle_claimed") from exc
    log.info("handle verified", extra={"fields": {"account": str(profile.id), "handle": identity.cf_handle}})
    return VerificationOut(status="verified", message="Verified. This handle is now tied to your account.")
