from datetime import date, datetime, timedelta, timezone

from app.services import gamification as g

TODAY = date(2026, 11, 30)  # a Monday


def solve(i, rating=None, tags=(), day=TODAY, contest=None):
    return g.Solve(contest_id=contest or 1000 + i, problem_index="A", name=f"P{i}", rating=rating, tags=tuple(tags),
                   solved_at=datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc) + timedelta(minutes=i),
                   local_date=day)


def test_base_xp_scales_with_difficulty_and_is_clamped():
    assert g.base_xp(None) == 25
    assert g.base_xp(800) == 34
    assert g.base_xp(500) == 25
    assert g.base_xp(3500) == 200


def test_level_progress_is_relative_to_current_level():
    assert g.level_info(0) == (1, 0, 250)
    assert g.level_info(2000) == (3, 1000, 1250)
    assert g.level_info(2250) == (4, 0, 1750)


def test_comfort_needs_five_rated_solves():
    assert g.comfort_rating([800] * 4) is None
    assert g.comfort_rating([800, 900, 1000, 1100, 1200]) == 1100


def test_stretch_bonus_relative_to_prior_level():
    history = [solve(i, 1000, day=TODAY - timedelta(days=10)) for i in range(6)]
    easy = solve(10, 1000)
    hard = solve(11, 1200)
    xp = g.compute_xp(history + [easy, hard], [], daily_goal=3)
    assert xp.annotations[6].stretch == 0
    assert xp.annotations[7].stretch == 50
    assert xp.annotations[7].record == 40  # beats previous hardest (1000)
    assert xp.stretch_solves == 1


def test_adaptive_stretch_threshold_moves_with_skill():
    """The same 1200 problem is a stretch for a 1000-level user but not a 1500-level one."""
    low = [solve(i, 1000) for i in range(6)] + [solve(20, 1200)]
    high = [solve(i, 1500) for i in range(6)] + [solve(20, 1200)]
    assert g.compute_xp(low, [], 3).annotations[-1].stretch == 50
    assert g.compute_xp(high, [], 3).annotations[-1].stretch == 0


def test_new_topic_bonus_capped_at_two_tags():
    solves = [solve(0, 800, ["math"]), solve(1, 800, ["dp", "graphs", "trees"])]
    xp = g.compute_xp(solves, [], 3)
    assert xp.annotations[0].new_topic == 0  # first solve is not "new" territory
    assert xp.annotations[1].new_topic == 30


def test_xp_is_deterministic():
    solves = [solve(i, 800 + 100 * (i % 5), ["math", "dp"][: i % 3], day=TODAY - timedelta(days=i % 9)) for i in range(40)]
    solves.sort(key=lambda s: s.solved_at)
    a = g.compute_xp(solves, [], 3)
    b = g.compute_xp(list(solves), [], 3)
    assert a.total == b.total and a.breakdown == b.breakdown


def test_daily_goal_reward_scales_with_goal_to_limit_gaming():
    solves = [solve(i, 800) for i in range(3)]
    assert g.compute_xp(solves, [], daily_goal=1).breakdown["daily_goal"] == 20
    assert g.compute_xp(solves, [], daily_goal=3).breakdown["daily_goal"] == 60
    assert "daily_goal" not in g.compute_xp(solves, [], daily_goal=4).breakdown


def test_contest_participation_rewards():
    c = [g.ContestResult(1, "Round 1", 0, 400, datetime(2026, 1, 1, tzinfo=timezone.utc)),
         g.ContestResult(2, "Round 2", 400, 350, datetime(2026, 2, 1, tzinfo=timezone.utc))]
    assert g.compute_xp([], c, 3).breakdown["contest"] == 50 + 25 + 50


def test_comeback_bonus_after_break():
    solves = [solve(0, 800, day=TODAY - timedelta(days=10)), solve(1, 800, day=TODAY)]
    assert g.compute_xp(solves, [], 3).breakdown["comeback"] == 30


def test_streak_grace_for_today_and_shields():
    days = {TODAY - timedelta(days=i) for i in range(1, 4)}
    s = g.streak_state(days, TODAY)
    assert s.current == 3 and not s.active_today  # today not over yet: not broken

    # 7 straight days earns a shield, which absorbs a single missed day
    seven = {TODAY - timedelta(days=i) for i in range(3, 10)}
    s = g.streak_state(seven | {TODAY - timedelta(days=1)}, TODAY)
    assert s.current == 8 and s.shields == 0

    # without a shield, a missed day resets
    s = g.streak_state({TODAY - timedelta(days=3), TODAY - timedelta(days=1)}, TODAY)
    assert s.current == 1 and s.longest == 1


def test_daily_quests_adapt_to_goal_and_comfort():
    solves = [solve(i, 900) for i in range(2)]
    xp = g.compute_xp(solves, [], 2)
    quests = {q.id: q for q in g.daily_quests(solves, xp.annotations, TODAY, daily_goal=2, comfort=1300)}
    assert quests["daily-goal"].target == 2 and quests["daily-goal"].completed
    assert "1400" in quests["stretch"].description
    assert "explore" in quests  # not enough history for a focus topic yet


def test_focus_quest_targets_weak_fundamental():
    history = [solve(i, 1000, ["implementation", "math", "greedy"], day=TODAY - timedelta(days=2)) for i in range(12)]
    xp = g.compute_xp(history, [], 3)
    quests = {q.id: q for q in g.daily_quests(history, xp.annotations, TODAY, 3, 1000)}
    assert "focus" in quests
    assert quests["focus"].hint not in ("implementation", "math", "greedy")


def test_weekly_quests():
    solves = [solve(i, 900, day=TODAY) for i in range(4)]
    xp = g.compute_xp(solves, [], 1)
    quests = {q.id: q for q in g.weekly_quests(solves, xp.annotations, TODAY, daily_goal=1)}
    assert quests["weekly-volume"].target == 4 and quests["weekly-volume"].completed
    assert quests["weekly-consistency"].progress == 1


def test_challenge_progress_with_filters_and_window():
    solves = [solve(0, 1300, ["dp"]), solve(1, 1100, ["dp"]), solve(2, 1500, ["math"], day=TODAY - timedelta(days=30))]
    rule = {"type": "solve_count", "target": 2, "filters": {"min_rating": 1200, "tags_any": ["dp", "math"]}}
    assert g.challenge_progress(rule, TODAY - timedelta(days=7), None, solves) == (1, 2, False)
    assert g.challenge_progress(rule, None, None, solves) == (2, 2, True)
    hardest = {"type": "hardest_rating", "target": 1400}
    assert g.challenge_progress(hardest, None, None, solves)[2]


def test_rank_for_boundaries():
    assert g.rank_for(None)["name"] == "Newbie"
    assert g.rank_for(1399)["name"] == "Pupil"
    assert g.rank_for(1400)["next_name"] == "Expert"
    assert g.rank_for(3500)["next_name"] is None


def test_achievements_unlock_by_tier():
    solves = [solve(i, 1000 + i * 50) for i in range(12)]
    xp = g.compute_xp(solves, [], 3)
    ach = {a.id: a for a in g.achievements(solves, xp, g.streak_state({TODAY}, TODAY), [], 12)}
    assert ach["solved-10"].unlocked and not ach["solved-50"].unlocked
    assert ach["hardest-1400"].unlocked
