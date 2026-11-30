"""Performance analytics: measured statistics plus clearly-labelled estimates."""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from statistics import mean

from .gamification import FUNDAMENTALS, IGNORED_TAGS, ContestResult, Solve, comfort_rating, week_start


@dataclass(frozen=True)
class Attempt:
    contest_id: int | None
    problem_index: str | None
    verdict: str
    submitted_at: datetime
    local_date: date


def activity(solves: list[Solve], attempts: list[Attempt], today: date, days: int = 371) -> list[dict]:
    start = today - timedelta(days=days - 1)
    solved = Counter(s.local_date for s in solves if s.local_date >= start)
    submitted = Counter(a.local_date for a in attempts if a.local_date >= start)
    return [
        {"date": start + timedelta(days=i), "solved": solved[start + timedelta(days=i)],
         "submissions": submitted[start + timedelta(days=i)]}
        for i in range(days)
    ]


def weekly(solves: list[Solve], today: date, weeks: int = 26) -> list[dict]:
    current = week_start(today)
    counts = Counter(week_start(s.local_date) for s in solves)
    rating_sums: dict[date, list[int]] = defaultdict(list)
    for s in solves:
        if s.rating is not None:
            rating_sums[week_start(s.local_date)].append(s.rating)
    out = []
    for i in range(weeks - 1, -1, -1):
        wk = current - timedelta(weeks=i)
        ratings = rating_sums.get(wk, [])
        out.append({"week": wk, "solved": counts[wk], "avg_rating": round(mean(ratings)) if ratings else None})
    return out


def difficulty_distribution(solves: list[Solve]) -> list[dict]:
    counts = Counter((s.rating // 100) * 100 for s in solves if s.rating is not None)
    unrated = sum(1 for s in solves if s.rating is None)
    if not counts:
        return [{"rating": None, "count": unrated}] if unrated else []
    lo, hi = min(counts), max(counts)
    rows: list[dict] = [{"rating": r, "count": counts[r]} for r in range(lo, hi + 100, 100)]
    if unrated:
        rows.append({"rating": None, "count": unrated})
    return rows


def topic_mastery(solves: list[Solve], attempts: list[Attempt], comfort: int,
                  band_share: dict[str, float] | None) -> list[dict]:
    """Per-topic stats. `mastery` is an ESTIMATE combining volume and difficulty.

    mastery = 60% * volume score (log-ish, 30 solves = full) + 40% * difficulty
    score (avg rating of your solves in the topic relative to your comfort level).
    """
    by_tag: dict[str, list[Solve]] = defaultdict(list)
    for s in solves:
        for t in s.tags:
            if t not in IGNORED_TAGS:
                by_tag[t].append(s)
    total = max(1, len(solves))
    tags = set(by_tag) | set(FUNDAMENTALS)
    rows = []
    for tag in tags:
        items = by_tag.get(tag, [])
        rated = [s.rating for s in items if s.rating is not None]
        avg = round(mean(rated)) if rated else None
        volume = min(1.0, len(items) / 30)
        difficulty = 0.0 if avg is None else max(0.0, min(1.0, 0.5 + (avg - comfort) / 800))
        rows.append({
            "tag": tag,
            "solved": len(items),
            "share": round(len(items) / total, 4),
            "expected_share": round(band_share.get(tag, 0.0), 4) if band_share else None,
            "avg_rating": avg,
            "max_rating": max(rated) if rated else None,
            "mastery": round(100 * (0.6 * volume + 0.4 * difficulty)),
            "fundamental": tag in FUNDAMENTALS,
        })
    rows.sort(key=lambda r: (-r["solved"], r["tag"]))
    return rows


def weak_topics(mastery_rows: list[dict], limit: int = 3) -> list[dict]:
    """Fundamentals where you are most under-practised relative to what appears at your level."""
    def gap(row: dict) -> float:
        expected = row["expected_share"] if row["expected_share"] is not None else 0.08
        return row["share"] - expected
    candidates = [r for r in mastery_rows if r["fundamental"]]
    return sorted(candidates, key=lambda r: (gap(r), r["solved"], r["tag"]))[:limit]


def success(attempts: list[Attempt], solves: list[Solve], since: date | None = None) -> dict:
    scoped = [a for a in attempts if since is None or a.local_date >= since]
    verdicts = Counter(a.verdict for a in scoped)
    total = len(scoped)
    accepted = verdicts.get("OK", 0)

    # First-try rate: of problems solved, how many were accepted on the first submission.
    first: dict[tuple, str] = {}
    for a in sorted(attempts, key=lambda a: a.submitted_at):
        key = (a.contest_id, a.problem_index)
        if key not in first and a.verdict not in ("COMPILATION_ERROR", "SKIPPED", "TESTING"):
            first[key] = a.verdict
    scoped_solves = [s for s in solves if since is None or s.local_date >= since]
    first_try = sum(1 for s in scoped_solves if first.get(s.key) == "OK")
    return {
        "submissions": total,
        "accepted": accepted,
        "acceptance_rate": round(accepted / total, 4) if total else None,
        "first_try_rate": round(first_try / len(scoped_solves), 4) if scoped_solves else None,
        "verdicts": [{"verdict": v, "count": c} for v, c in verdicts.most_common()],
    }


def records(solves: list[Solve], contests: list[ContestResult], longest_streak: int) -> dict:
    by_day = Counter(s.local_date for s in solves)
    by_week = Counter(week_start(s.local_date) for s in solves)
    hardest = max((s for s in solves if s.rating is not None), key=lambda s: (s.rating, -s.solved_at.timestamp()), default=None)
    best_day = max(by_day.items(), key=lambda kv: (kv[1], kv[0]), default=None)
    best_week = max(by_week.items(), key=lambda kv: (kv[1], kv[0]), default=None)
    best_contest = max(contests, key=lambda c: c.new_rating - c.old_rating, default=None)
    return {
        "hardest_solve": None if not hardest else {
            "contest_id": hardest.contest_id, "problem_index": hardest.problem_index,
            "name": hardest.name, "rating": hardest.rating, "date": hardest.local_date},
        "best_day": None if not best_day else {"date": best_day[0], "solved": best_day[1]},
        "best_week": None if not best_week else {"week": best_week[0], "solved": best_week[1]},
        "longest_streak": longest_streak,
        "peak_rating": max((c.new_rating for c in contests), default=None),
        "best_contest_gain": None if not best_contest or best_contest.new_rating <= best_contest.old_rating else {
            "contest_name": best_contest.contest_name, "delta": best_contest.new_rating - best_contest.old_rating},
    }


def trends(solves: list[Solve], today: date) -> dict:
    """Last 30 days vs the 30 before."""
    cur_start, prev_start = today - timedelta(days=29), today - timedelta(days=59)
    cur = [s for s in solves if s.local_date >= cur_start]
    prev = [s for s in solves if prev_start <= s.local_date < cur_start]

    def avg(items: list[Solve]) -> int | None:
        r = [s.rating for s in items if s.rating is not None]
        return round(mean(r)) if r else None

    return {
        "solved_30d": len(cur), "solved_prev_30d": len(prev),
        "avg_rating_30d": avg(cur), "avg_rating_prev_30d": avg(prev),
        "active_days_30d": len({s.local_date for s in cur}),
    }


def estimated_level(solves: list[Solve], cf_rating: int | None) -> dict:
    """ESTIMATE of comfortable practice difficulty, with how it was derived."""
    rated = [s.rating for s in solves if s.rating is not None]
    comfort = comfort_rating(rated)
    if comfort is not None:
        return {"comfort": comfort, "source": "solves",
                "explanation": "70th percentile of the ratings of your last 25 rated solves."}
    if cf_rating:
        return {"comfort": max(800, (cf_rating // 100) * 100), "source": "contest_rating",
                "explanation": "Based on your contest rating until you have 5 rated solves."}
    return {"comfort": 800, "source": "default",
            "explanation": "Starting point until you have 5 rated solves."}
