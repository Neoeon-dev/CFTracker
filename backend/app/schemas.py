from datetime import date, datetime
from typing import Any, Literal, Optional
from zoneinfo import ZoneInfo, available_timezones

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

HANDLE_PATTERN = r"^[A-Za-z0-9_.\-]{3,24}$"


# ---------------------------------------------------------------------------
# Account
# ---------------------------------------------------------------------------

class IdentityOut(BaseModel):
    handle: str
    verified: bool
    verified_at: Optional[datetime] = None
    rating: Optional[int] = None
    max_rating: Optional[int] = None
    rank: Optional[str] = None
    max_rank: Optional[str] = None
    avatar_url: Optional[str] = None
    last_synced_at: Optional[datetime] = None
    sync_status: str
    sync_error: Optional[str] = None
    history_complete: bool


class AccountOut(BaseModel):
    id: str
    email: Optional[str]
    display_name: Optional[str]
    role: Literal["user", "admin"]
    timezone: str
    target_rating: Optional[int]
    daily_goal: int
    theme: Literal["dark", "light", "system"]
    onboarded: bool
    identity: Optional[IdentityOut]


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: Optional[str] = Field(default=None, max_length=60)
    timezone: Optional[str] = None
    target_rating: Optional[int] = Field(default=None, ge=800, le=4000)
    clear_target_rating: bool = False
    daily_goal: Optional[int] = Field(default=None, ge=1, le=20)
    theme: Optional[Literal["dark", "light", "system"]] = None
    complete_onboarding: bool = False

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, tz: Optional[str]) -> Optional[str]:
        if tz is None:
            return tz
        if tz not in available_timezones():
            raise ValueError("Unknown timezone")
        ZoneInfo(tz)
        return tz

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() or None if v is not None else v


class LinkHandleIn(BaseModel):
    handle: str = Field(pattern=HANDLE_PATTERN)


class VerificationOut(BaseModel):
    status: Literal["pending", "verified", "expired", "not_started"]
    contest_id: Optional[int] = None
    problem_index: Optional[str] = None
    problem_url: Optional[str] = None
    expires_at: Optional[datetime] = None
    message: str


class SyncOut(BaseModel):
    handle: str
    fetched: int
    inserted: int
    new_solved: int
    contests: int
    backfilled: bool
    duration_ms: int


# ---------------------------------------------------------------------------
# Dashboard / analytics
# ---------------------------------------------------------------------------

class RankOut(BaseModel):
    name: str
    min: int
    key: str
    next_name: Optional[str]
    next_min: Optional[int]


class QuestOut(BaseModel):
    id: str
    kind: str
    title: str
    description: str
    progress: int
    target: int
    reward_xp: int
    completed: bool
    hint: Optional[str] = None


class ChallengeOut(BaseModel):
    id: str
    slug: str
    title: str
    description: str
    icon: str
    reward_xp: int
    starts_on: Optional[date]
    ends_on: Optional[date]
    progress: int
    target: int
    completed: bool
    rule_type: str


class AchievementOut(BaseModel):
    id: str
    title: str
    description: str
    category: str
    progress: int
    target: int
    unlocked: bool
    tier: int


class RecommendationOut(BaseModel):
    contest_id: int
    problem_index: str
    name: str
    rating: int
    tags: list[str]
    solved_count: int
    slot: str
    reasons: list[str]
    url: str


class SolvedProblemOut(BaseModel):
    contest_id: int
    problem_index: str
    name: str
    rating: Optional[int]
    tags: list[str]
    solved_at: datetime
    xp: int
    url: str


class ProgressionOut(BaseModel):
    level: int
    level_title: str
    xp_total: int
    level_xp: int
    level_xp_needed: int
    xp_breakdown: dict[str, int]
    rating: Optional[int]
    max_rating: Optional[int]
    rank: RankOut
    max_rank: Optional[RankOut]
    target_rating: Optional[int]
    current_streak: int
    longest_streak: int
    streak_shields: int
    active_today: bool
    solved_today: int
    total_solved: int
    comfort_rating: int
    comfort_source: str
    comfort_explanation: str


class DashboardOut(BaseModel):
    today: date
    timezone: str
    has_data: bool
    progression: ProgressionOut
    daily_quests: list[QuestOut]
    weekly_quests: list[QuestOut]
    challenges: list[ChallengeOut]
    recommendations: list[RecommendationOut]
    recommendations_available: bool
    weak_topics: list[dict[str, Any]]
    today_solves: list[SolvedProblemOut]
    next_milestone: Optional[AchievementOut]
    recent_unlocks: list[AchievementOut]


class AnalyticsOut(BaseModel):
    today: date
    rating_history: list[dict[str, Any]]
    activity: list[dict[str, Any]]
    weekly: list[dict[str, Any]]
    difficulty: list[dict[str, Any]]
    topics: list[dict[str, Any]]
    success: dict[str, Any]
    success_30d: dict[str, Any]
    records: dict[str, Any]
    trends: dict[str, Any]
    estimate: dict[str, Any]


class SubmissionOut(BaseModel):
    id: int
    contest_id: Optional[int]
    problem_index: Optional[str]
    name: Optional[str]
    rating: Optional[int]
    verdict: str
    language: Optional[str]
    submitted_at: datetime
    url: Optional[str]


class SubmissionPage(BaseModel):
    items: list[SubmissionOut]
    next_cursor: Optional[int]


# ---------------------------------------------------------------------------
# Admin
# ---------------------------------------------------------------------------

class ChallengeRule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["solve_count", "practice_days", "hardest_rating"]
    target: int = Field(ge=1, le=10000)
    filters: dict[str, Any] = Field(default_factory=dict)

    @field_validator("filters")
    @classmethod
    def validate_filters(cls, filters: dict[str, Any]) -> dict[str, Any]:
        allowed = {"min_rating", "max_rating", "tags_any", "tags_all", "contest_ids"}
        unknown = set(filters) - allowed
        if unknown:
            raise ValueError(f"Unknown filter(s): {', '.join(sorted(unknown))}")
        for key in ("min_rating", "max_rating"):
            v = filters.get(key)
            if v is not None and (not isinstance(v, int) or isinstance(v, bool) or not 0 <= v <= 4000):
                raise ValueError(f"{key} must be an integer between 0 and 4000")
        for key in ("tags_any", "tags_all"):
            v = filters.get(key)
            if v is not None and (not isinstance(v, list) or not all(isinstance(t, str) and t for t in v)):
                raise ValueError(f"{key} must be an array of tag names")
        v = filters.get("contest_ids")
        if v is not None and (not isinstance(v, list) or not all(isinstance(c, int) and not isinstance(c, bool) for c in v)):
            raise ValueError("contest_ids must be an array of integers")
        lo, hi = filters.get("min_rating"), filters.get("max_rating")
        if lo is not None and hi is not None and lo > hi:
            raise ValueError("min_rating must not exceed max_rating")
        return {k: v for k, v in filters.items() if v not in (None, [])}


class ChallengeBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=3, max_length=80)
    description: str = Field(min_length=3, max_length=400)
    icon: str = Field(default="trophy", max_length=24)
    reward_xp: int = Field(default=100, ge=0, le=5000)
    starts_on: Optional[date] = None
    ends_on: Optional[date] = None
    definition: ChallengeRule
    active: bool = True
    is_template: bool = False

    @model_validator(mode="after")
    def check_window(self):
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValueError("ends_on must be on or after starts_on")
        return self


class ChallengeCreate(ChallengeBase):
    slug: str = Field(min_length=3, max_length=50, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class ChallengeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, min_length=3, max_length=80)
    description: Optional[str] = Field(default=None, min_length=3, max_length=400)
    icon: Optional[str] = Field(default=None, max_length=24)
    reward_xp: Optional[int] = Field(default=None, ge=0, le=5000)
    starts_on: Optional[date] = None
    ends_on: Optional[date] = None
    definition: Optional[ChallengeRule] = None
    active: Optional[bool] = None


class ChallengeAdminOut(BaseModel):
    id: str
    slug: str
    title: str
    description: str
    icon: str
    reward_xp: int
    starts_on: Optional[date]
    ends_on: Optional[date]
    definition: dict[str, Any]
    active: bool
    is_template: bool
    created_at: datetime
    updated_at: datetime


class ChallengePage(BaseModel):
    items: list[ChallengeAdminOut]
    total: int
    limit: int
    offset: int


class SystemHealthOut(BaseModel):
    database: bool
    accounts: int
    admins: int
    identities: int
    verified_identities: int
    submissions: int
    problems: int
    problemset_synced_at: Optional[datetime]
    syncs_running: int
    syncs_failed: list[dict[str, Any]]
    recent_syncs: list[dict[str, Any]]
