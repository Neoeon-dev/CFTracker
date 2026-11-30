"""Codeforces synchronisation.

* Idempotent: submissions are inserted with ON CONFLICT DO NOTHING keyed on
  the Codeforces submission id, so re-running a sync never duplicates data.
* Incremental: newest-first, stopping at the newest stored submission. An
  identity whose history is incomplete (legacy 30-day bootstrap) does one full
  pass to backfill.
* Concurrency-safe: a sync claims the identity with a conditional UPDATE. A
  second concurrent sync gets a 409 instead of racing. A claim older than
  `sync_stale_after_seconds` is treated as dead (crashed worker) and reclaimed.
* Each page commits on its own, so a failure midway keeps what was stored.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from ..codeforces import CodeforcesClient, CodeforcesError, CodeforcesUnavailable
from ..config import settings
from ..errors import AppError, Conflict, RateLimited, UpstreamError
from ..models import CfIdentity, Problem, RatingChange, Submission
from .. import repositories as repo

log = logging.getLogger("cfquest.sync")


@dataclass
class SyncResult:
    handle: str
    fetched: int
    inserted: int
    new_solved: int
    contests: int
    backfilled: bool
    duration_ms: int


def _now() -> datetime:
    return datetime.now(timezone.utc)


def claim(db: Session, identity_id: UUID) -> bool:
    stale = _now() - timedelta(seconds=settings.sync_stale_after_seconds)
    row = db.execute(
        update(CfIdentity)
        .where(CfIdentity.id == identity_id)
        .where((CfIdentity.sync_status != "running") | (CfIdentity.sync_started_at < stale) | CfIdentity.sync_started_at.is_(None))
        .values(sync_status="running", sync_started_at=_now(), sync_error=None)
        .returning(CfIdentity.id)
    ).first()
    db.commit()
    return row is not None


def release(db: Session, identity_id: UUID, *, error: str | None) -> None:
    db.rollback()
    values: dict = {"sync_status": "failed" if error else "idle", "sync_error": error}
    if not error:
        values["last_synced_at"] = _now()
    db.execute(update(CfIdentity).where(CfIdentity.id == identity_id).values(**values))
    db.commit()


def upsert_page(db: Session, identity: CfIdentity, page: list[dict]) -> tuple[int, int]:
    """Store one page of submissions with a fixed number of round-trips."""
    problems: dict[tuple[int, str], dict] = {}
    for raw in page:
        p = raw.get("problem") or {}
        if p.get("contestId") is None or p.get("index") is None:
            continue
        key = (int(p["contestId"]), str(p["index"]))
        problems[key] = {"contest_id": key[0], "problem_index": key[1], "name": p.get("name", "Unknown"),
                         "rating": p.get("rating"), "tags": p.get("tags", [])}

    ids: dict[tuple[int, str], int] = {}
    if problems:
        stmt = pg_insert(Problem).values(list(problems.values()))
        stmt = stmt.on_conflict_do_update(
            index_elements=[Problem.contest_id, Problem.problem_index],
            set_={"name": stmt.excluded.name,
                  "rating": func.coalesce(stmt.excluded.rating, Problem.rating),
                  "tags": stmt.excluded.tags},
        ).returning(Problem.id, Problem.contest_id, Problem.problem_index)
        for pid, cid, idx in db.execute(stmt).all():
            ids[(cid, idx)] = pid

    values = []
    for raw in page:
        p = raw.get("problem") or {}
        key = (int(p["contestId"]), str(p["index"])) if p.get("contestId") is not None and p.get("index") is not None else None
        values.append({
            "id": int(raw["id"]), "user_id": identity.id, "problem_id": ids.get(key) if key else None,
            "contest_id": key[0] if key else None, "problem_index": key[1] if key else None,
            "verdict": raw.get("verdict") or "TESTING", "programming_language": raw.get("programmingLanguage"),
            "submitted_at": datetime.fromtimestamp(raw["creationTimeSeconds"], tz=timezone.utc),
            "handle": identity.cf_handle,
        })
    if not values:
        return 0, 0
    stmt = pg_insert(Submission).values(values)
    # A submission still being judged is stored as TESTING; refresh its verdict later.
    stmt = stmt.on_conflict_do_update(
        index_elements=[Submission.id],
        set_={"verdict": stmt.excluded.verdict},
        where=Submission.verdict == "TESTING",
    ).returning(Submission.id, Submission.verdict, text("(xmax = 0) AS inserted"))
    rows = db.execute(stmt).all()
    inserted = [r for r in rows if r[2]]
    return len(inserted), sum(1 for r in rows if r[1] == "OK")


async def refresh_identity(db: Session, cf: CodeforcesClient, identity: CfIdentity) -> int:
    """Profile info + contest history. Returns number of contests stored."""
    info = await cf.user_info(identity.cf_handle)
    identity.cf_handle = info.get("handle", identity.cf_handle)  # canonical casing
    identity.rating = info.get("rating")
    identity.max_rating = info.get("maxRating")
    identity.rank = info.get("rank")
    identity.max_rank = info.get("maxRank")
    identity.avatar_url = info.get("titlePhoto") or info.get("avatar")
    identity.info_synced_at = _now()

    history = await cf.user_rating(identity.cf_handle)
    if history:
        stmt = pg_insert(RatingChange).values([
            {"cf_user_id": identity.id, "contest_id": h["contestId"], "contest_name": h.get("contestName", ""),
             "contest_rank": h.get("rank"), "old_rating": h["oldRating"], "new_rating": h["newRating"],
             "rated_at": datetime.fromtimestamp(h["ratingUpdateTimeSeconds"], tz=timezone.utc)}
            for h in history
        ])
        db.execute(stmt.on_conflict_do_nothing(index_elements=[RatingChange.cf_user_id, RatingChange.contest_id]))
    db.commit()
    return len(history)


async def sync_identity(db: Session, cf: CodeforcesClient, identity: CfIdentity, *, force: bool = False) -> SyncResult:
    if not force and identity.last_synced_at and identity.sync_status != "failed":
        elapsed = (_now() - identity.last_synced_at).total_seconds()
        if elapsed < settings.sync_cooldown_seconds:
            wait = int(settings.sync_cooldown_seconds - elapsed) + 1
            raise RateLimited(f"Synced moments ago. You can sync again in {wait}s.", retry_after=wait)
    if not claim(db, identity.id):
        raise Conflict("A sync for this handle is already running.", code="sync_in_progress")

    started = time.monotonic()
    fetched = inserted = new_solved = contests = 0
    backfill = not identity.history_complete
    try:
        latest = db.scalar(select(func.max(Submission.id)).where(Submission.user_id == identity.id))
        cutoff = None
        if latest is None and settings.initial_sync_days > 0:
            cutoff = _now() - timedelta(days=settings.initial_sync_days)
            backfill = False
        stop_at = None if backfill else (int(latest) if latest is not None else None)

        async for page in cf.submissions(identity.cf_handle, settings.sync_page_size, stop_at_id=stop_at, cutoff_utc=cutoff):
            fetched += len(page)
            a, b = upsert_page(db, identity, page)
            inserted += a
            new_solved += b
            db.commit()

        if backfill or (latest is None and cutoff is None):
            identity.history_complete = True
        db.commit()

        stale_info = not identity.info_synced_at or (_now() - identity.info_synced_at).total_seconds() > settings.identity_refresh_seconds
        if stale_info or inserted:
            contests = await refresh_identity(db, cf, identity)
    except CodeforcesUnavailable as exc:
        release(db, identity.id, error=str(exc))
        raise UpstreamError(str(exc)) from exc
    except CodeforcesError as exc:
        release(db, identity.id, error=str(exc))
        raise AppError(str(exc), code="codeforces_rejected") from exc
    except Exception:
        release(db, identity.id, error="Internal error during sync")
        log.exception("sync failed", extra={"fields": {"handle": identity.cf_handle}})
        raise

    release(db, identity.id, error=None)
    db.refresh(identity)
    result = SyncResult(identity.cf_handle, fetched, inserted, new_solved, contests, backfill,
                        int((time.monotonic() - started) * 1000))
    log.info("sync complete", extra={"fields": result.__dict__})
    return result


def problemset_is_stale(db: Session) -> bool:
    state = repo.get_state(db, "problemset")
    synced = state.value.get("synced_at") if state else None
    return not synced or _now() - datetime.fromisoformat(synced) >= timedelta(hours=settings.problemset_refresh_hours)


async def ensure_problemset(db: Session, cf: CodeforcesClient, *, force: bool = False) -> bool:
    """Refresh global problem metadata + solve counts if stale. Returns True if refreshed."""
    if not force and not problemset_is_stale(db):
        return False
    # Claim refresh so concurrent requests don't all download ~10k problems.
    claimed = db.execute(text(
        "insert into system_state (key, value, updated_at) values ('problemset_lock', '{}'::jsonb, now()) "
        "on conflict (key) do update set updated_at = now() "
        "where system_state.updated_at < now() - interval '5 minutes' returning key"
    )).first()
    db.commit()
    if not claimed:
        return False
    try:
        data = await cf.problemset()
        counts = {(s["contestId"], s["index"]): s.get("solvedCount", 0) for s in data.get("problemStatistics", [])}
        rows = [
            {"contest_id": p["contestId"], "problem_index": p["index"], "name": p.get("name", "Unknown"),
             "rating": p.get("rating"), "tags": p.get("tags", []),
             "solved_count": counts.get((p["contestId"], p["index"]), 0)}
            for p in data.get("problems", []) if p.get("contestId") is not None
        ]
        for i in range(0, len(rows), 2000):
            stmt = pg_insert(Problem).values(rows[i:i + 2000])
            db.execute(stmt.on_conflict_do_update(
                index_elements=[Problem.contest_id, Problem.problem_index],
                set_={"name": stmt.excluded.name, "rating": stmt.excluded.rating,
                      "tags": stmt.excluded.tags, "solved_count": stmt.excluded.solved_count},
            ))
        repo.set_state(db, "problemset", {"synced_at": _now().isoformat(), "problems": len(rows)})
        db.execute(text("delete from system_state where key = 'problemset_lock'"))
        db.commit()
        log.info("problemset refreshed", extra={"fields": {"problems": len(rows)}})
        return True
    except CodeforcesError as exc:
        db.rollback()
        db.execute(text("delete from system_state where key = 'problemset_lock'"))
        db.commit()
        log.warning("problemset refresh failed", extra={"fields": {"error": str(exc)}})
        return False
