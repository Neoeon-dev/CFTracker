"""Administrator routes. Every route depends on require_admin (server-side role check)."""

import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import require_admin
from ..codeforces import CodeforcesClient, get_codeforces
from ..db import get_db
from ..errors import Conflict, NotFound
from ..models import CfIdentity, Challenge, Problem, Profile, Submission
from ..schemas import ChallengeAdminOut, ChallengeCreate, ChallengePage, ChallengeUpdate, SystemHealthOut
from ..services.sync import ensure_problemset
from .. import repositories as repo

router = APIRouter(prefix="/api/admin", tags=["admin"])
log = logging.getLogger("cfquest.admin")


def _out(c: Challenge) -> ChallengeAdminOut:
    return ChallengeAdminOut(
        id=str(c.id), slug=c.slug, title=c.title, description=c.description, icon=c.icon, reward_xp=c.reward_xp,
        starts_on=c.starts_on, ends_on=c.ends_on, definition=c.definition, active=c.active,
        is_template=c.is_template, created_at=c.created_at, updated_at=c.updated_at,
    )


def _get(db: Session, challenge_id: UUID) -> Challenge:
    c = db.get(Challenge, challenge_id)
    if c is None:
        raise NotFound("Challenge not found.")
    return c


@router.get("/challenges", response_model=ChallengePage)
def list_challenges(limit: int = Query(default=50, ge=1, le=200), offset: int = Query(default=0, ge=0),
                    templates: bool | None = None, _: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    q = select(Challenge)
    if templates is not None:
        q = q.where(Challenge.is_template.is_(templates))
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    rows = db.scalars(q.order_by(Challenge.created_at.desc()).limit(limit).offset(offset)).all()
    return ChallengePage(items=[_out(c) for c in rows], total=total, limit=limit, offset=offset)


@router.post("/challenges", response_model=ChallengeAdminOut, status_code=201)
def create_challenge(body: ChallengeCreate, admin: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    data = body.model_dump()
    data["definition"] = body.definition.model_dump()
    challenge = Challenge(**data, created_by=admin.id)
    db.add(challenge)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise Conflict("A challenge with that slug already exists.", code="slug_taken") from exc
    db.refresh(challenge)
    log.info("challenge created", extra={"fields": {"admin": str(admin.id), "slug": challenge.slug}})
    return _out(challenge)


@router.patch("/challenges/{challenge_id}", response_model=ChallengeAdminOut)
def update_challenge(challenge_id: UUID, body: ChallengeUpdate, admin: Profile = Depends(require_admin),
                     db: Session = Depends(get_db)):
    c = _get(db, challenge_id)
    fields = body.model_dump(exclude_unset=True)
    if "definition" in fields and body.definition is not None:
        fields["definition"] = body.definition.model_dump()
    for key, value in fields.items():
        setattr(c, key, value)
    if c.starts_on and c.ends_on and c.ends_on < c.starts_on:
        db.rollback()
        raise Conflict("ends_on must be on or after starts_on.", code="invalid_window")
    c.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(c)
    log.info("challenge updated", extra={"fields": {"admin": str(admin.id), "slug": c.slug, "fields": sorted(fields)}})
    return _out(c)


@router.delete("/challenges/{challenge_id}", response_model=ChallengeAdminOut)
def archive_challenge(challenge_id: UUID, admin: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    """Deactivates (never deletes) so completed rewards stay reproducible."""
    c = _get(db, challenge_id)
    c.active = False
    c.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(c)
    log.info("challenge archived", extra={"fields": {"admin": str(admin.id), "slug": c.slug}})
    return _out(c)


@router.get("/health", response_model=SystemHealthOut)
def system_health(_: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    db.execute(text("select 1"))
    count = lambda model, *where: db.scalar(select(func.count()).select_from(model).where(*where)) or 0  # noqa: E731
    state = repo.get_state(db, "problemset")
    failed = db.execute(
        select(CfIdentity.cf_handle, CfIdentity.sync_error, CfIdentity.sync_started_at)
        .where(CfIdentity.sync_status == "failed").order_by(CfIdentity.sync_started_at.desc()).limit(10)
    ).all()
    recent = db.execute(
        select(CfIdentity.cf_handle, CfIdentity.last_synced_at, CfIdentity.sync_status)
        .where(CfIdentity.last_synced_at.is_not(None)).order_by(CfIdentity.last_synced_at.desc()).limit(10)
    ).all()
    return SystemHealthOut(
        database=True,
        accounts=count(Profile), admins=count(Profile, Profile.role == "admin"),
        identities=count(CfIdentity), verified_identities=count(Profile, Profile.handle_verified.is_(True)),
        submissions=count(Submission), problems=count(Problem),
        problemset_synced_at=datetime.fromisoformat(state.value["synced_at"]) if state and state.value.get("synced_at") else None,
        syncs_running=count(CfIdentity, CfIdentity.sync_status == "running"),
        syncs_failed=[{"handle": h, "error": e, "at": t} for h, e, t in failed],
        recent_syncs=[{"handle": h, "at": t, "status": s} for h, t, s in recent],
    )


@router.post("/problemset/refresh")
async def refresh_problemset(_: Profile = Depends(require_admin), db: Session = Depends(get_db),
                             cf: CodeforcesClient = Depends(get_codeforces)):
    refreshed = await ensure_problemset(db, cf, force=True)
    return {"refreshed": refreshed}
