"""Deterministic gamification engine.

Everything here is a pure function of a user's synced history plus their
settings, so scores are reproducible: re-running on the same data always gives
the same XP, level, quests and achievements. Nothing is stored.

Anti-farming: XP is earned per *unique* problem (first accepted submission
only); re-solving a problem, or submitting it again, earns nothing.

XP rules (all documented in the UI's "Where your XP comes from" breakdown):

Per unique problem
  base         25 + 0.09 * (rating - 700), clamped to [25, 200]; unrated = 25
  stretch      +25 if rating >= comfort + 100, +50 if >= comfort + 200
               (comfort = your level *before* this solve; needs 5 rated solves)
  record       +40 for beating your previous hardest rated solve
  new_topic    +15 per tag you had never solved before (max 2 per problem)
  weak_topic   +20 when the problem trains one of your 3 least-practised
               fundamentals at that moment (needs 10 prior solves)
Per active day
  active_day   +10
  daily_goal   +20 x daily goal when you hit your daily goal
  streak       +15 when the previous day was also active
  comeback     +30 for returning after 3+ idle days
Per week (Monday start)
  weekly       +100 for 4 x daily goal solves, +100 for 4 active days,
               +120 for 2 stretch solves
Contests
  contest      +50 per rated contest, +25 more when your rating went up
Challenges
  challenge    reward_xp of each admin challenge you complete
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any, Iterable

FUNDAMENTALS = [
    "implementation", "math", "greedy", "brute force", "constructive algorithms",
    "sortings", "binary search", "dp", "strings", "number theory",
    "data structures", "graphs", "two pointers", "dfs and similar", "trees",
    "bitmasks", "combinatorics",
]
IGNORED_TAGS = {"*special"}

RANKS = [
    # (name, min rating, CSS token)
    ("Newbie", 0, "newbie"),
    ("Pupil", 1200, "pupil"),
    ("Specialist", 1400, "specialist"),
    ("Expert", 1600, "expert"),
    ("Candidate Master", 1900, "cm"),
    ("Master", 2100, "master"),
    ("International Master", 2300, "im"),
    ("Grandmaster", 2400, "gm"),
    ("International Grandmaster", 2600, "igm"),
    ("Legendary Grandmaster", 3000, "lgm"),
]

LEVEL_TITLES = [
    "Initiate", "Apprentice", "Problem Solver", "Grinder", "Tactician",
    "Algorithmist", "Strategist", "Architect", "Virtuoso", "Legend",
]


@dataclass(frozen=True)
class Solve:
    contest_id: int
    problem_index: str
    name: str
    rating: int | None
    tags: tuple[str, ...]
    solved_at: datetime
    local_date: date

    @property
    def key(self) -> tuple[int, str]:
        return (self.contest_id, self.problem_index)


@dataclass(frozen=True)
class ContestResult:
    contest_id: int
    contest_name: str
    old_rating: int
    new_rating: int
    rated_at: datetime
    rank: int | None = None


@dataclass
class SolveAnnotation:
    base: int
    stretch: int = 0
    record: int = 0
    new_topic: int = 0
    weak_topic: int = 0
    comfort_before: int | None = None

    @property
    def total(self) -> int:
        return self.base + self.stretch + self.record + self.new_topic + self.weak_topic


@dataclass
class XpResult:
    total: int
    breakdown: dict[str, int]
    annotations: list[SolveAnnotation]
    stretch_solves: int
    records: int
    new_topics: int


@dataclass
class StreakState:
    current: int
    longest: int
    shields: int
    active_today: bool


@dataclass
class Quest:
    id: str
    title: str
    description: str
    progress: int
    target: int
    reward_xp: int
    completed: bool
    kind: str = "daily"
    hint: str | None = None


@dataclass
class Achievement:
    id: str
    title: str
    description: str
    category: str
    progress: int
    target: int
    unlocked: bool
    tier: int = 1


# ---------------------------------------------------------------------------
# Ratings, ranks, levels
# ---------------------------------------------------------------------------

def rank_for(rating: int | None) -> dict[str, Any]:
    r = rating or 0
    current = RANKS[0]
    for rank in RANKS:
        if r >= rank[1]:
            current = rank
    idx = RANKS.index(current)
    nxt = RANKS[idx + 1] if idx + 1 < len(RANKS) else None
    return {
        "name": current[0], "min": current[1], "key": current[2],
        "next_name": nxt[0] if nxt else None, "next_min": nxt[1] if nxt else None,
    }


def base_xp(rating: int | None) -> int:
    if rating is None:
        return 25
    return max(25, min(200, 25 + round((rating - 700) * 0.09)))


def level_info(score: int) -> tuple[int, int, int]:
    """(level, xp inside this level, xp needed to finish this level)."""
    level = max(1, int(math.sqrt(max(score, 0) / 250)) + 1)
    floor = 250 * (level - 1) ** 2
    ceiling = 250 * level ** 2
    return level, score - floor, ceiling - floor


def title_for_level(level: int) -> str:
    return LEVEL_TITLES[min((level - 1) // 3, len(LEVEL_TITLES) - 1)]


def comfort_rating(ratings: list[int], minimum: int = 5) -> int | None:
    """Estimated comfortable difficulty: 70th percentile of the last 25 rated solves, floored to 100."""
    recent = ratings[-25:]
    if len(recent) < minimum:
        return None
    ordered = sorted(recent)
    value = ordered[min(len(ordered) - 1, int(0.7 * len(ordered)))]
    return max(800, (value // 100) * 100)


def week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _weakest_fundamentals(tag_counts: Counter, n: int = 3) -> list[str]:
    return sorted(FUNDAMENTALS, key=lambda t: (tag_counts[t], FUNDAMENTALS.index(t)))[:n]


# ---------------------------------------------------------------------------
# XP
# ---------------------------------------------------------------------------

def compute_xp(solves: list[Solve], contests: list[ContestResult], daily_goal: int,
               completed_challenge_rewards: Iterable[int] = ()) -> XpResult:
    """`solves` must be unique problems ordered by solve time."""
    breakdown: dict[str, int] = defaultdict(int)
    annotations: list[SolveAnnotation] = []
    rated_history: list[int] = []
    best_rating: int | None = None
    tag_counts: Counter = Counter()
    seen_tags: set[str] = set()
    stretch_solves = records = new_topics = 0
    stretch_by_week: Counter = Counter()

    for index, s in enumerate(solves):
        ann = SolveAnnotation(base=base_xp(s.rating))
        comfort = comfort_rating(rated_history)
        ann.comfort_before = comfort
        if s.rating is not None:
            if comfort is not None and s.rating >= comfort + 200:
                ann.stretch = 50
            elif comfort is not None and s.rating >= comfort + 100:
                ann.stretch = 25
            if ann.stretch:
                stretch_solves += 1
                stretch_by_week[week_start(s.local_date)] += 1
            if best_rating is not None and len(rated_history) >= 3 and s.rating > best_rating:
                ann.record = 40
                records += 1
        tags = [t for t in s.tags if t not in IGNORED_TAGS]
        fresh = [t for t in tags if t not in seen_tags]
        if index > 0 and fresh:
            ann.new_topic = 15 * min(2, len(fresh))
            new_topics += len(fresh)
        if index >= 10:
            weakest = set(_weakest_fundamentals(tag_counts))
            if weakest.intersection(tags):
                ann.weak_topic = 20

        for key in ("base", "stretch", "record", "new_topic", "weak_topic"):
            breakdown[key] += getattr(ann, key)
        annotations.append(ann)

        if s.rating is not None:
            rated_history.append(s.rating)
            best_rating = s.rating if best_rating is None else max(best_rating, s.rating)
        tag_counts.update(tags)
        seen_tags.update(tags)

    # Daily rules
    by_day: Counter = Counter(s.local_date for s in solves)
    days = sorted(by_day)
    goal = max(1, daily_goal)
    previous: date | None = None
    for d in days:
        breakdown["active_day"] += 10
        if by_day[d] >= goal:
            breakdown["daily_goal"] += min(200, 20 * goal)
        if previous is not None and d == previous + timedelta(days=1):
            breakdown["streak"] += 15
        if previous is not None and (d - previous).days > 3:
            breakdown["comeback"] += 30
        previous = d

    # Weekly rules
    week_solves: Counter = Counter()
    week_days: dict[date, set[date]] = defaultdict(set)
    for d in days:
        week_solves[week_start(d)] += by_day[d]
        week_days[week_start(d)].add(d)
    for wk in week_solves:
        if week_solves[wk] >= 4 * goal:
            breakdown["weekly"] += 100
        if len(week_days[wk]) >= 4:
            breakdown["weekly"] += 100
        if stretch_by_week[wk] >= 2:
            breakdown["weekly"] += 120

    for c in contests:
        breakdown["contest"] += 50 + (25 if c.new_rating > c.old_rating else 0)

    for reward in completed_challenge_rewards:
        breakdown["challenge"] += int(reward)

    return XpResult(
        total=sum(breakdown.values()), breakdown=dict(breakdown), annotations=annotations,
        stretch_solves=stretch_solves, records=records, new_topics=new_topics,
    )


# ---------------------------------------------------------------------------
# Streaks (forgiving)
# ---------------------------------------------------------------------------

def streak_state(active_days: set[date], today: date) -> StreakState:
    """Consecutive practice days, with streak shields.

    Every 7 consecutive active days earns a shield (max 2). A missed day spends
    a shield instead of breaking the streak. Today never counts as missed: the
    streak is "at risk", not broken, until the day is over.
    """
    if not active_days:
        return StreakState(0, 0, 0, False)
    run = longest = shields = consecutive = 0
    d = min(active_days)
    while d <= today:
        if d in active_days:
            run += 1
            consecutive += 1
            if consecutive % 7 == 0:
                shields = min(2, shields + 1)
        elif d != today:
            consecutive = 0
            if run > 0 and shields > 0:
                shields -= 1
            else:
                run = 0
                shields = 0
        longest = max(longest, run)
        d += timedelta(days=1)
    return StreakState(current=run, longest=longest, shields=shields, active_today=today in active_days)


# ---------------------------------------------------------------------------
# Quests (adaptive)
# ---------------------------------------------------------------------------

def daily_quests(solves: list[Solve], annotations: list[SolveAnnotation], today: date,
                 daily_goal: int, comfort: int) -> list[Quest]:
    goal = max(1, daily_goal)
    today_idx = [i for i, s in enumerate(solves) if s.local_date == today]
    before_today = [s for s in solves if s.local_date < today]
    count = len(today_idx)
    stretch_today = sum(1 for i in today_idx if annotations[i].stretch)

    quests = [
        Quest("daily-goal", "Daily target", f"Solve {goal} problem{'s' if goal != 1 else ''} today.",
              min(count, goal), goal, min(200, 20 * goal), count >= goal),
        Quest("stretch", "Stretch yourself", f"Solve a problem rated {comfort + 100}+ (above your comfort zone).",
              min(stretch_today, 1), 1, 25, stretch_today >= 1, hint=f"{comfort + 100}–{comfort + 300}"),
    ]

    if len(before_today) >= 10:
        counts: Counter = Counter(t for s in before_today for t in s.tags)
        weakest = _weakest_fundamentals(counts)
        focus = weakest[today.toordinal() % len(weakest)]
        hit = any(focus in solves[i].tags and annotations[i].weak_topic for i in today_idx)
        quests.append(Quest("focus", f"Focus: {focus}",
                            f"Solve a {focus} problem — one of your least practised topics.",
                            int(hit), 1, 20, hit, hint=focus))
    else:
        hit = any(annotations[i].new_topic for i in today_idx)
        quests.append(Quest("explore", "Explore a new topic",
                            "Solve a problem with a tag you haven't solved before.",
                            int(hit), 1, 15, hit))
    return quests


def weekly_quests(solves: list[Solve], annotations: list[SolveAnnotation], today: date,
                  daily_goal: int) -> list[Quest]:
    wk = week_start(today)
    idx = [i for i, s in enumerate(solves) if week_start(s.local_date) == wk]
    count = len(idx)
    days = len({solves[i].local_date for i in idx})
    stretch = sum(1 for i in idx if annotations[i].stretch)
    target = 4 * max(1, daily_goal)
    return [
        Quest("weekly-volume", "Weekly volume", f"Solve {target} problems this week.",
              min(count, target), target, 100, count >= target, kind="weekly"),
        Quest("weekly-consistency", "Show up", "Practise on 4 different days this week.",
              min(days, 4), 4, 100, days >= 4, kind="weekly"),
        Quest("weekly-stretch", "Level up", "Solve 2 problems above your comfort zone this week.",
              min(stretch, 2), 2, 120, stretch >= 2, kind="weekly"),
    ]


# ---------------------------------------------------------------------------
# Achievements
# ---------------------------------------------------------------------------

def achievements(solves: list[Solve], xp: XpResult, streak: StreakState, contests: list[ContestResult],
                 by_day_max: int) -> list[Achievement]:
    total = len(solves)
    hardest = max((s.rating for s in solves if s.rating is not None), default=0)
    tags = {t for s in solves for t in s.tags if t not in IGNORED_TAGS}
    best_contest = max((c.new_rating for c in contests), default=0)

    defs: list[tuple[str, str, str, str, int, list[int]]] = [
        ("solved", "Solver", "Solve {n} unique problems.", "volume", total, [1, 10, 50, 100, 250, 500, 1000]),
        ("streak", "Consistency", "Reach a {n}-day streak.", "discipline", streak.longest, [3, 7, 14, 30, 60, 100]),
        ("hardest", "Summit", "Solve a problem rated {n}+.", "mastery", hardest, [1000, 1200, 1400, 1600, 1900, 2100, 2400]),
        ("stretch", "Outgrow", "Solve {n} problems above your comfort zone.", "growth", xp.stretch_solves, [1, 10, 25, 50, 100]),
        ("topics", "Polymath", "Solve problems across {n} different topics.", "breadth", len(tags), [5, 10, 20, 30]),
        ("records", "Personal best", "Beat your hardest solve {n} times.", "growth", xp.records, [1, 5, 10, 20]),
        ("day", "Marathon", "Solve {n} problems in a single day.", "volume", by_day_max, [5, 10, 15]),
        ("contests", "Competitor", "Compete in {n} rated contests.", "contests", len(contests), [1, 10, 25, 50]),
        ("contest-rating", "Rated", "Reach a contest rating of {n}.", "contests", best_contest, [1200, 1400, 1600, 1900, 2100]),
    ]
    out: list[Achievement] = []
    for key, title, desc, category, progress, tiers in defs:
        for tier, target in enumerate(tiers, start=1):
            out.append(Achievement(
                id=f"{key}-{target}", title=f"{title} {_roman(tier)}", description=desc.format(n=target),
                category=category, progress=min(progress, target), target=target,
                unlocked=progress >= target, tier=tier,
            ))
    return out


def _roman(n: int) -> str:
    return ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"][n - 1]


# ---------------------------------------------------------------------------
# Custom (admin) challenges
# ---------------------------------------------------------------------------

def problem_matches_filters(rating: int | None, tags: Iterable[str], contest_id: int, filters: dict) -> bool:
    min_rating, max_rating = filters.get("min_rating"), filters.get("max_rating")
    if min_rating is not None and (rating is None or rating < min_rating):
        return False
    if max_rating is not None and (rating is None or rating > max_rating):
        return False
    tag_set = set(tags)
    tags_any = set(filters.get("tags_any") or [])
    tags_all = set(filters.get("tags_all") or [])
    if tags_any and not tag_set & tags_any:
        return False
    if tags_all and not tags_all <= tag_set:
        return False
    contest_ids = set(filters.get("contest_ids") or [])
    return not contest_ids or contest_id in contest_ids


def challenge_progress(definition: dict, starts_on: date | None, ends_on: date | None,
                       solves: list[Solve]) -> tuple[int, int, bool]:
    kind = definition.get("type")
    target = int(definition.get("target", 1))
    filters = definition.get("filters") or {}
    matching = [
        s for s in solves
        if (not starts_on or s.local_date >= starts_on)
        and (not ends_on or s.local_date <= ends_on)
        and problem_matches_filters(s.rating, s.tags, s.contest_id, filters)
    ]
    if kind == "solve_count":
        progress = len(matching)
    elif kind == "practice_days":
        progress = len({s.local_date for s in matching})
    elif kind == "hardest_rating":
        progress = max((s.rating or 0 for s in matching), default=0)
    else:
        progress = 0
    return min(progress, target), target, progress >= target
