"""Composes engine output into API responses for one account."""

from __future__ import annotations

import logging
from collections import Counter
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from ..codeforces import CodeforcesClient, problem_url
from ..models import CfIdentity, Profile
from ..schemas import (AchievementOut, AnalyticsOut, ChallengeOut, DashboardOut, ProgressionOut, QuestOut,
                       RankOut, RecommendationOut, SolvedProblemOut)
from .. import repositories as repo
from . import analytics as an
from . import gamification as g
from .recommendations import recommend
from .sync import ensure_problemset

log = logging.getLogger("cfquest.dashboard")


class _Context:
    """Everything derived from one account's history, computed once per request."""

    def __init__(self, db: Session, profile: Profile):
        self.profile = profile
        self.tz = ZoneInfo(profile.timezone)
        self.today = datetime.now(self.tz).date()
        self.identity: CfIdentity | None = db.get(CfIdentity, profile.cf_user_id) if profile.cf_user_id else None
        if self.identity is not None:
            self.solves = repo.load_solves(db, self.identity.id, self.tz)
            self.attempts = repo.load_attempts(db, self.identity.id, self.tz)
            self.contests = repo.load_contests(db, self.identity.id)
        else:
            self.solves, self.attempts, self.contests = [], [], []

        self.challenges = repo.active_challenges(db)
        self.challenge_progress = {
            c.id: g.challenge_progress(c.definition or {}, c.starts_on, c.ends_on, self.solves)
            for c in self.challenges
        }
        completed_rewards = [c.reward_xp for c in self.challenges if self.challenge_progress[c.id][2]]
        self.xp = g.compute_xp(self.solves, self.contests, profile.daily_goal, completed_rewards)
        self.streak = g.streak_state({s.local_date for s in self.solves}, self.today)
        self.estimate = an.estimated_level(self.solves, self.identity.rating if self.identity else None)
        self.comfort = self.estimate["comfort"]
        by_day = Counter(s.local_date for s in self.solves)
        self.achievements = g.achievements(self.solves, self.xp, self.streak, self.contests, max(by_day.values(), default=0))


def _rank(rating: int | None) -> RankOut:
    return RankOut(**g.rank_for(rating))


def _achievement(a: g.Achievement) -> AchievementOut:
    return AchievementOut(**a.__dict__)


def _quest(q: g.Quest) -> QuestOut:
    return QuestOut(**q.__dict__)


def progression(ctx: _Context) -> ProgressionOut:
    level, level_xp, needed = g.level_info(ctx.xp.total)
    identity = ctx.identity
    return ProgressionOut(
        level=level, level_title=g.title_for_level(level), xp_total=ctx.xp.total, level_xp=level_xp,
        level_xp_needed=needed, xp_breakdown=ctx.xp.breakdown,
        rating=identity.rating if identity else None, max_rating=identity.max_rating if identity else None,
        rank=_rank(identity.rating if identity else None),
        max_rank=_rank(identity.max_rating) if identity and identity.max_rating else None,
        target_rating=ctx.profile.target_rating,
        current_streak=ctx.streak.current, longest_streak=ctx.streak.longest, streak_shields=ctx.streak.shields,
        active_today=ctx.streak.active_today, solved_today=sum(1 for s in ctx.solves if s.local_date == ctx.today),
        total_solved=len(ctx.solves), comfort_rating=ctx.comfort, comfort_source=ctx.estimate["source"],
        comfort_explanation=ctx.estimate["explanation"],
    )


def _topic_rows(db: Session, ctx: _Context) -> list[dict]:
    share = repo.band_tag_share(db, ctx.comfort - 200, ctx.comfort + 200)
    return an.topic_mastery(ctx.solves, ctx.attempts, ctx.comfort, share or None)


async def build_dashboard(db: Session, cf: CodeforcesClient, profile: Profile) -> DashboardOut:
    ctx = _Context(db, profile)

    if repo.get_state(db, "problemset") is None:
        # First run on this database: recommendations need the catalogue once.
        # Later refreshes happen in the background (see api/me.py).
        try:
            await ensure_problemset(db, cf)
        except Exception:  # best-effort; never fail the dashboard
            db.rollback()
            log.exception("problemset refresh failed")

    weak = an.weak_topics(_topic_rows(db, ctx))
    candidates = repo.candidate_problems(db, ctx.comfort - 200, ctx.comfort + 300)
    solved_keys = {s.key for s in ctx.solves}
    attempted = {(a.contest_id, a.problem_index) for a in ctx.attempts if a.contest_id is not None} - solved_keys
    recs = recommend(candidates, solved=solved_keys, attempted=attempted, comfort=ctx.comfort,
                     weak_tags=[w["tag"] for w in weak], target_rating=profile.target_rating,
                     seed=f"{profile.id}:{ctx.today.isoformat()}")

    today_idx = [i for i, s in enumerate(ctx.solves) if s.local_date == ctx.today]
    locked = [a for a in ctx.achievements if not a.unlocked]
    next_milestone = max(locked, key=lambda a: (a.progress / a.target, -a.target), default=None)
    unlocked = [a for a in ctx.achievements if a.unlocked]

    return DashboardOut(
        today=ctx.today, timezone=profile.timezone, has_data=bool(ctx.attempts),
        progression=progression(ctx),
        daily_quests=[_quest(q) for q in g.daily_quests(ctx.solves, ctx.xp.annotations, ctx.today, profile.daily_goal, ctx.comfort)],
        weekly_quests=[_quest(q) for q in g.weekly_quests(ctx.solves, ctx.xp.annotations, ctx.today, profile.daily_goal)],
        challenges=[
            ChallengeOut(id=str(c.id), slug=c.slug, title=c.title, description=c.description, icon=c.icon,
                         reward_xp=c.reward_xp, starts_on=c.starts_on, ends_on=c.ends_on,
                         progress=ctx.challenge_progress[c.id][0], target=ctx.challenge_progress[c.id][1],
                         completed=ctx.challenge_progress[c.id][2], rule_type=str((c.definition or {}).get("type")))
            for c in ctx.challenges
            if c.active and (not c.starts_on or c.starts_on <= ctx.today) and (not c.ends_on or c.ends_on >= ctx.today)
        ],
        recommendations=[RecommendationOut(**r.__dict__, url=problem_url(r.contest_id, r.problem_index)) for r in recs],
        recommendations_available=bool(candidates),
        weak_topics=weak,
        today_solves=[
            SolvedProblemOut(contest_id=ctx.solves[i].contest_id, problem_index=ctx.solves[i].problem_index,
                             name=ctx.solves[i].name, rating=ctx.solves[i].rating, tags=list(ctx.solves[i].tags),
                             solved_at=ctx.solves[i].solved_at, xp=ctx.xp.annotations[i].total,
                             url=problem_url(ctx.solves[i].contest_id, ctx.solves[i].problem_index))
            for i in reversed(today_idx)
        ],
        next_milestone=_achievement(next_milestone) if next_milestone else None,
        recent_unlocks=[_achievement(a) for a in unlocked[-3:]],
    )


def build_analytics(db: Session, profile: Profile) -> AnalyticsOut:
    ctx = _Context(db, profile)
    topics = _topic_rows(db, ctx)
    return AnalyticsOut(
        today=ctx.today,
        rating_history=[
            {"contest_id": c.contest_id, "contest_name": c.contest_name, "date": c.rated_at.astimezone(ctx.tz).date(),
             "rating": c.new_rating, "delta": c.new_rating - c.old_rating, "rank": c.rank}
            for c in ctx.contests
        ],
        activity=an.activity(ctx.solves, ctx.attempts, ctx.today),
        weekly=an.weekly(ctx.solves, ctx.today),
        difficulty=an.difficulty_distribution(ctx.solves),
        topics=topics,
        success=an.success(ctx.attempts, ctx.solves),
        success_30d=an.success(ctx.attempts, ctx.solves, since=ctx.today.fromordinal(ctx.today.toordinal() - 29)),
        records=an.records(ctx.solves, ctx.contests, ctx.streak.longest),
        trends=an.trends(ctx.solves, ctx.today),
        estimate=ctx.estimate,
    )


def build_achievements(db: Session, profile: Profile) -> list[AchievementOut]:
    return [_achievement(a) for a in _Context(db, profile).achievements]


def build_solves_for_day(db: Session, profile: Profile, day) -> list[SolvedProblemOut]:
    ctx = _Context(db, profile)
    return [
        SolvedProblemOut(contest_id=s.contest_id, problem_index=s.problem_index, name=s.name, rating=s.rating,
                         tags=list(s.tags), solved_at=s.solved_at, xp=ctx.xp.annotations[i].total,
                         url=problem_url(s.contest_id, s.problem_index))
        for i, s in enumerate(ctx.solves) if s.local_date == day
    ]
