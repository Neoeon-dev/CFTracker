"""Explainable problem recommendations.

Heuristic, deterministic per account per day:
  * warm-up   one problem just at/below your comfort level
  * focus     two problems in your weakest fundamentals, around your level
  * stretch   one problem 100-300 above your comfort level (toward your goal)
  * revisit   a problem you attempted but never solved, if one is in range

Candidates come from the shared problemset (with global solve counts). Among
eligible problems we prefer well-tested ones (many solvers) from recent
contests, then pick from the best ~25 with a per-day seeded hash so the list
rotates daily but stays stable within a day.
"""

from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass, field

from .gamification import IGNORED_TAGS


@dataclass(frozen=True)
class Candidate:
    contest_id: int
    problem_index: str
    name: str
    rating: int
    tags: tuple[str, ...]
    solved_count: int


@dataclass
class Recommendation:
    contest_id: int
    problem_index: str
    name: str
    rating: int
    tags: list[str]
    solved_count: int
    slot: str
    reasons: list[str] = field(default_factory=list)


def _seeded(seed: str, c: Candidate) -> float:
    h = hashlib.sha256(f"{seed}:{c.contest_id}{c.problem_index}".encode()).digest()
    return int.from_bytes(h[:8], "big") / 2**64


def _quality(c: Candidate, newest_contest: int) -> float:
    popularity = math.log10(max(c.solved_count, 1))            # 0..~5
    recency = max(0.0, 1 - (newest_contest - c.contest_id) / 1500)  # 0..1
    return popularity + 1.5 * recency


def recommend(candidates: list[Candidate], *, solved: set[tuple[int, str]],
              attempted: set[tuple[int, str]], comfort: int, weak_tags: list[str],
              target_rating: int | None, seed: str) -> list[Recommendation]:
    pool = [
        c for c in candidates
        if c.contest_id < 100000 and not IGNORED_TAGS.intersection(c.tags)
        and (c.contest_id, c.problem_index) not in solved
    ]
    if not pool:
        return []
    newest = max(c.contest_id for c in pool)
    picked: set[tuple[int, str]] = set()
    out: list[Recommendation] = []

    def choose(slot: str, lo: int, hi: int, *, tag: str | None = None, only_attempted: bool = False,
               reasons: list[str]) -> None:
        eligible = [
            c for c in pool
            if lo <= c.rating <= hi
            and (c.contest_id, c.problem_index) not in picked
            and ((c.contest_id, c.problem_index) in attempted) == only_attempted
            and (tag is None or tag in c.tags)
        ]
        if not eligible:
            return
        eligible.sort(key=lambda c: -_quality(c, newest))
        best = min(eligible[:25], key=lambda c: _seeded(seed + slot + (tag or ""), c))
        picked.add((best.contest_id, best.problem_index))
        out.append(Recommendation(best.contest_id, best.problem_index, best.name, best.rating,
                                  list(best.tags), best.solved_count, slot, reasons))

    choose("revisit", comfort - 200, comfort + 300, only_attempted=True,
           reasons=["You attempted this before but haven't solved it yet."])
    choose("warmup", comfort - 200, comfort,
           reasons=[f"At or just below your comfort level ({comfort}) — a confident start."])
    for tag in weak_tags[:2]:
        choose("focus", comfort - 100, comfort + 100, tag=tag,
               reasons=[f"Trains {tag}, one of your least practised topics.",
                        f"Rated near your comfort level ({comfort})."])
    stretch_reasons = [f"Rated above your comfort level ({comfort}) — this is how your level rises."]
    if target_rating:
        stretch_reasons.append(f"Moves you toward your {target_rating} goal.")
    choose("stretch", comfort + 100, comfort + 300, reasons=stretch_reasons)
    if len(out) < 4:
        choose("practice", comfort - 100, comfort + 200,
               reasons=[f"Solid practice around your comfort level ({comfort})."])
    return out
