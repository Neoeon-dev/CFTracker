"""Routes for the signed-in account. Ownership comes only from the token:
there is no user id or handle parameter a caller could tamper with."""

import logging
from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from ..auth import current_account
from ..codeforces import CodeforcesClient, get_codeforces, problem_url
from ..db import SessionLocal, get_db
from ..errors import AppError
from ..models import CfIdentity, Profile
from ..ratelimit import limiter
from ..schemas import (AccountOut, AchievementOut, AnalyticsOut, DashboardOut, LinkHandleIn, SettingsUpdate,
                       SolvedProblemOut, SubmissionOut, SubmissionPage, SyncOut, VerificationOut)
from ..services import accounts, dashboard
from ..services.sync import ensure_problemset, problemset_is_stale, sync_identity
from .. import repositories as repo

router = APIRouter(prefix="/api/me", tags=["me"])
log = logging.getLogger("cfquest.api")


def _identity(db: Session, account: Profile) -> CfIdentity:
    if account.cf_user_id is None:
        raise AppError("Link a Codeforces handle first.", code="handle_required", status_code=409)
    identity = db.get(CfIdentity, account.cf_user_id)
    assert identity is not None
    return identity


async def _refresh_problemset(cf: CodeforcesClient) -> None:
    db = SessionLocal()
    try:
        await ensure_problemset(db, cf)
    except Exception:
        log.exception("background problemset refresh failed")
    finally:
        db.close()


@router.get("", response_model=AccountOut)
def me(account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    return accounts.account_out(db, account)


@router.patch("", response_model=AccountOut)
def update_me(body: SettingsUpdate, account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    accounts.update_settings(db, account, body)
    return accounts.account_out(db, account)


@router.put("/handle", response_model=AccountOut)
async def link_handle(body: LinkHandleIn, account: Profile = Depends(current_account), db: Session = Depends(get_db),
                      cf: CodeforcesClient = Depends(get_codeforces)):
    limiter.check(f"link:{account.id}", limit=10, window_seconds=600)
    await accounts.link_handle(db, cf, account, body.handle)
    return accounts.account_out(db, account)


@router.delete("/handle", response_model=AccountOut)
def unlink_handle(account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    accounts.unlink_handle(db, account)
    return accounts.account_out(db, account)


@router.get("/handle/verification", response_model=VerificationOut)
def verification(account: Profile = Depends(current_account)):
    return accounts.verification_status(account)


@router.post("/handle/verification", response_model=VerificationOut)
def start_verification(account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    limiter.check(f"verify-start:{account.id}", limit=5, window_seconds=600)
    return accounts.start_verification(db, account)


@router.post("/handle/verification/check", response_model=VerificationOut)
async def check_verification(account: Profile = Depends(current_account), db: Session = Depends(get_db),
                             cf: CodeforcesClient = Depends(get_codeforces)):
    limiter.check(f"verify-check:{account.id}", limit=6, window_seconds=60)
    return await accounts.check_verification(db, cf, account)


@router.post("/sync", response_model=SyncOut)
async def sync(account: Profile = Depends(current_account), db: Session = Depends(get_db),
               cf: CodeforcesClient = Depends(get_codeforces)):
    limiter.check(f"sync:{account.id}", limit=10, window_seconds=600)
    result = await sync_identity(db, cf, _identity(db, account))
    return SyncOut(**result.__dict__)


@router.get("/dashboard", response_model=DashboardOut)
async def get_dashboard(background: BackgroundTasks, account: Profile = Depends(current_account),
                        db: Session = Depends(get_db), cf: CodeforcesClient = Depends(get_codeforces)):
    out = await dashboard.build_dashboard(db, cf, account)
    if problemset_is_stale(db):
        background.add_task(_refresh_problemset, cf)
    return out


@router.get("/analytics", response_model=AnalyticsOut)
def get_analytics(account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    return dashboard.build_analytics(db, account)


@router.get("/achievements", response_model=list[AchievementOut])
def get_achievements(account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    return dashboard.build_achievements(db, account)


@router.get("/days/{day}", response_model=list[SolvedProblemOut])
def solves_for_day(day: date, account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    return dashboard.build_solves_for_day(db, account, day)


@router.get("/submissions", response_model=SubmissionPage)
def submissions(limit: int = Query(default=30, ge=1, le=100), cursor: int | None = Query(default=None, ge=1),
                account: Profile = Depends(current_account), db: Session = Depends(get_db)):
    if account.cf_user_id is None:
        return SubmissionPage(items=[], next_cursor=None)
    rows, more = repo.recent_submissions(db, account.cf_user_id, limit=limit, before_id=cursor)
    items = [
        SubmissionOut(id=s.id, contest_id=s.contest_id, problem_index=s.problem_index, name=p.name if p else None,
                      rating=p.rating if p else None, verdict=s.verdict, language=s.programming_language,
                      submitted_at=s.submitted_at,
                      url=problem_url(s.contest_id, s.problem_index) if s.contest_id and s.problem_index else None)
        for s, p in rows
    ]
    return SubmissionPage(items=items, next_cursor=items[-1].id if more and items else None)
