"""Database queries. Kept in one module: the app has few aggregates."""

from __future__ import annotations

from collections import Counter
from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import CfIdentity, Challenge, Problem, Profile, RatingChange, Submission, SystemState
from .services.analytics import Attempt
from .services.gamification import ContestResult, Solve
from .services.recommendations import Candidate


def find_identity_by_handle(db: Session, handle: str) -> CfIdentity | None:
    return db.scalar(select(CfIdentity).where(func.lower(CfIdentity.cf_handle) == handle.strip().lower()))


def load_solves(db: Session, cf_user_id: UUID, tz: ZoneInfo) -> list[Solve]:
    """First accepted submission per unique problem, ordered by solve time."""
    first_ok = (
        select(Submission.contest_id, Submission.problem_index, Submission.problem_id, Submission.submitted_at)
        .where(Submission.user_id == cf_user_id, Submission.verdict == "OK", Submission.problem_id.is_not(None))
        .distinct(Submission.contest_id, Submission.problem_index)
        .order_by(Submission.contest_id, Submission.problem_index, Submission.submitted_at, Submission.id)
        .subquery()
    )
    rows = db.execute(
        select(Problem.contest_id, Problem.problem_index, Problem.name, Problem.rating, Problem.tags, first_ok.c.submitted_at)
        .join(first_ok, first_ok.c.problem_id == Problem.id)
        .order_by(first_ok.c.submitted_at, Problem.contest_id, Problem.problem_index)
    ).all()
    return [
        Solve(contest_id=r[0], problem_index=r[1], name=r[2], rating=r[3], tags=tuple(r[4] or ()),
              solved_at=r[5], local_date=r[5].astimezone(tz).date())
        for r in rows
    ]


def load_attempts(db: Session, cf_user_id: UUID, tz: ZoneInfo) -> list[Attempt]:
    rows = db.execute(
        select(Submission.contest_id, Submission.problem_index, Submission.verdict, Submission.submitted_at)
        .where(Submission.user_id == cf_user_id)
        .order_by(Submission.submitted_at)
    ).all()
    return [Attempt(r[0], r[1], r[2], r[3], r[3].astimezone(tz).date()) for r in rows]


def load_contests(db: Session, cf_user_id: UUID) -> list[ContestResult]:
    rows = db.scalars(
        select(RatingChange).where(RatingChange.cf_user_id == cf_user_id).order_by(RatingChange.rated_at)
    ).all()
    return [ContestResult(r.contest_id, r.contest_name, r.old_rating, r.new_rating, r.rated_at, r.contest_rank) for r in rows]


def recent_submissions(db: Session, cf_user_id: UUID, *, limit: int, before_id: int | None):
    q = (
        select(Submission, Problem)
        .outerjoin(Problem, Submission.problem_id == Problem.id)
        .where(Submission.user_id == cf_user_id)
        .order_by(Submission.id.desc())
        .limit(limit + 1)
    )
    if before_id is not None:
        q = q.where(Submission.id < before_id)
    rows = db.execute(q).all()
    return rows[:limit], len(rows) > limit


def candidate_problems(db: Session, lo: int, hi: int) -> list[Candidate]:
    rows = db.execute(
        select(Problem.contest_id, Problem.problem_index, Problem.name, Problem.rating, Problem.tags, Problem.solved_count)
        .where(Problem.rating.between(lo, hi), Problem.solved_count.is_not(None), Problem.contest_id < 100000)
    ).all()
    return [Candidate(r[0], r[1], r[2], r[3], tuple(r[4] or ()), r[5] or 0) for r in rows]


def band_tag_share(db: Session, lo: int, hi: int) -> dict[str, float]:
    """Share of problems in a rating band carrying each tag (from the global problemset)."""
    rows = db.execute(
        select(Problem.tags).where(Problem.rating.between(lo, hi), Problem.solved_count.is_not(None))
    ).scalars().all()
    if not rows:
        return {}
    counts: Counter = Counter(t for tags in rows for t in (tags or ()))
    return {t: c / len(rows) for t, c in counts.items()}


def active_challenges(db: Session) -> list[Challenge]:
    return list(db.scalars(
        select(Challenge).where(Challenge.is_template.is_(False)).order_by(Challenge.created_at)
    ).all())


def get_state(db: Session, key: str) -> SystemState | None:
    return db.get(SystemState, key)


def set_state(db: Session, key: str, value: dict) -> None:
    from sqlalchemy.dialects.postgresql import insert as pg_insert
    stmt = pg_insert(SystemState).values(key=key, value=value, updated_at=datetime.now().astimezone())
    db.execute(stmt.on_conflict_do_update(index_elements=[SystemState.key],
                                          set_={"value": stmt.excluded.value, "updated_at": stmt.excluded.updated_at}))


def identity_owner_verified(db: Session, cf_user_id: UUID, exclude: UUID | None = None) -> Profile | None:
    q = select(Profile).where(Profile.cf_user_id == cf_user_id, Profile.handle_verified.is_(True))
    if exclude is not None:
        q = q.where(Profile.id != exclude)
    return db.scalar(q)
