from app.services.recommendations import Candidate, recommend


def pool():
    out = []
    for i in range(300):
        rating = 800 + (i % 16) * 100
        tags = (["dp"] if i % 3 == 0 else []) + (["graphs"] if i % 5 == 0 else []) + ["implementation"]
        out.append(Candidate(1500 + i, "A", f"P{i}", rating, tuple(tags), 1000 + i))
    out.append(Candidate(1499, "B", "special", 1200, ("*special",), 99999))
    out.append(Candidate(100500, "A", "gym", 1200, (), 99999))
    return out


def test_recommendations_cover_slots_and_explain_themselves():
    recs = recommend(pool(), solved=set(), attempted=set(), comfort=1200, weak_tags=["dp", "graphs"],
                     target_rating=1600, seed="u:2026-11-30")
    slots = [r.slot for r in recs]
    assert "warmup" in slots and "stretch" in slots and slots.count("focus") == 2
    for r in recs:
        assert r.reasons
        assert r.contest_id < 100000 and "*special" not in r.tags
    stretch = next(r for r in recs if r.slot == "stretch")
    assert 1300 <= stretch.rating <= 1500
    assert any("1600" in reason for reason in stretch.reasons)
    focus = [r for r in recs if r.slot == "focus"]
    assert {"dp", "graphs"} == {t for r in focus for t in r.tags if t in ("dp", "graphs")}


def test_excludes_solved_and_prefers_revisits():
    p = pool()
    solved = {(c.contest_id, c.problem_index) for c in p[:150]}
    attempted = {(p[200].contest_id, p[200].problem_index)}
    recs = recommend(p, solved=solved, attempted=attempted, comfort=p[200].rating, weak_tags=[], target_rating=None, seed="s")
    assert all((r.contest_id, r.problem_index) not in solved for r in recs)
    assert recs[0].slot == "revisit" and recs[0].contest_id == p[200].contest_id


def test_deterministic_per_seed_and_rotates_daily():
    a = recommend(pool(), solved=set(), attempted=set(), comfort=1200, weak_tags=["dp"], target_rating=None, seed="u:1")
    b = recommend(pool(), solved=set(), attempted=set(), comfort=1200, weak_tags=["dp"], target_rating=None, seed="u:1")
    c = recommend(pool(), solved=set(), attempted=set(), comfort=1200, weak_tags=["dp"], target_rating=None, seed="u:2")
    assert [r.contest_id for r in a] == [r.contest_id for r in b]
    assert [r.contest_id for r in a] != [r.contest_id for r in c]


def test_no_candidates_returns_empty():
    assert recommend([], solved=set(), attempted=set(), comfort=1200, weak_tags=[], target_rating=None, seed="s") == []
