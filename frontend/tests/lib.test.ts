import { describe, expect, it } from 'vitest'
import { emptyForm, formToPayload, jsonToForm, challengeToForm, slugify } from '../lib/challengeForm'
import { clampPct, relativeTime, shortDate, signed } from '../lib/format'
import { nextMission } from '../lib/mission'
import { nextRank, rankFor, rankProgress } from '../lib/ranks'
import type { Dashboard } from '../lib/types'

describe('ranks', () => {
  it('maps ratings to Codeforces ranks at the boundaries', () => {
    expect(rankFor(null).name).toBe('Newbie')
    expect(rankFor(1199).name).toBe('Newbie')
    expect(rankFor(1200).name).toBe('Pupil')
    expect(rankFor(1899).name).toBe('Expert')
    expect(rankFor(2400).name).toBe('Grandmaster')
    expect(nextRank(1500)?.name).toBe('Expert')
    expect(nextRank(3100)).toBeNull()
  })
  it('computes progress within the current rank', () => {
    expect(rankProgress(1300)).toBeCloseTo(0.5)
    expect(rankProgress(3500)).toBe(1)
  })
})

describe('format', () => {
  it('clamps percentages', () => {
    expect(clampPct(5, 4)).toBe(100)
    expect(clampPct(1, 0)).toBe(0)
  })
  it('renders dates without timezone drift', () => {
    expect(shortDate('2026-01-01')).toBe('Jan 1')
  })
  it('signs numbers', () => {
    expect(signed(12)).toBe('+12')
    expect(signed(-3)).toBe('−3')
  })
  it('formats relative time', () => {
    const now = Date.parse('2026-11-30T12:00:00Z')
    expect(relativeTime('2026-11-30T11:58:00Z', now)).toBe('2m ago')
    expect(relativeTime(null, now)).toBe('never')
  })
})

describe('challenge form', () => {
  it('builds a valid payload with only non-empty filters', () => {
    const f = { ...emptyForm(), title: 'DP Week', slug: slugify('DP Week!'), description: 'Solve dp', tags_any: 'dp, greedy ', min_rating: '1200' }
    const { payload, errors } = formToPayload(f)
    expect(errors).toEqual({})
    expect(payload).toMatchObject({ slug: 'dp-week', definition: { type: 'solve_count', target: 5, filters: { min_rating: 1200, tags_any: ['dp', 'greedy'] } } })
    expect((payload!.definition as { filters: object }).filters).not.toHaveProperty('max_rating')
  })
  it('reports field errors instead of submitting', () => {
    const { payload, errors } = formToPayload({ ...emptyForm(), slug: 'Bad Slug', min_rating: '1500', max_rating: '1000', starts_on: '2026-12-10', ends_on: '2026-12-01' })
    expect(payload).toBeUndefined()
    expect(Object.keys(errors).sort()).toEqual(['description', 'ends_on', 'max_rating', 'slug', 'title'])
  })
  it('round-trips through the JSON editor', () => {
    const f = { ...emptyForm(), title: 'Ten days', slug: 'ten-days', description: 'Practise ten days', type: 'practice_days' as const, target: '10' }
    const json = JSON.stringify(formToPayload(f).payload)
    expect(jsonToForm(json).form).toEqual(f)
    expect(jsonToForm('{').error).toBeTruthy()
    expect(jsonToForm('{"title":"x"}').error).toMatch(/definition/)
  })
  it('loads legacy challenges', () => {
    const f = challengeToForm({ slug: 'old', title: 'Old', description: 'd', icon: '🏆', reward_xp: 100, starts_on: null, ends_on: null,
      definition: { type: 'hardest_rating', target: 1400, filters: {} }, active: true, is_template: false })
    expect(f.type).toBe('hardest_rating')
  })
})

function dashboard(over: Partial<Dashboard['progression']> = {}, extra: Partial<Dashboard> = {}): Dashboard {
  return {
    today: '2026-11-30', timezone: 'UTC', has_data: true,
    progression: {
      level: 3, level_title: 'Initiate', xp_total: 2000, level_xp: 1000, level_xp_needed: 1250, xp_breakdown: {},
      rating: 1300, max_rating: 1350, rank: { name: 'Pupil', min: 1200, key: 'pupil', next_name: 'Specialist', next_min: 1400 },
      max_rank: null, target_rating: 1600, current_streak: 4, longest_streak: 9, streak_shields: 0, active_today: false,
      solved_today: 0, total_solved: 120, comfort_rating: 1200, comfort_source: 'solves', comfort_explanation: '', ...over,
    },
    daily_quests: [{ id: 'stretch', kind: 'daily', title: 'Stretch', description: '', progress: 0, target: 1, reward_xp: 25, completed: false, hint: null }],
    weekly_quests: [], challenges: [], recommendations_available: true, weak_topics: [], today_solves: [], next_milestone: null, recent_unlocks: [],
    recommendations: [
      { contest_id: 1, problem_index: 'A', name: 'Warm', rating: 1100, tags: [], solved_count: 1, slot: 'warmup', reasons: ['x'], url: 'https://cf/1A' },
      { contest_id: 2, problem_index: 'B', name: 'Hard', rating: 1400, tags: [], solved_count: 1, slot: 'stretch', reasons: ['x'], url: 'https://cf/2B' },
    ],
    ...extra,
  }
}

describe('next mission', () => {
  it('asks for a sync when there is no data', () => {
    expect(nextMission(dashboard({}, { has_data: false }), 3).state).toBe('no-data')
  })
  it('starts the day with a warm-up and mentions the streak', () => {
    const m = nextMission(dashboard(), 3)
    expect(m.headline).toMatch(/solve 3 problems/)
    expect(m.action?.href).toBe('https://cf/1A')
    expect(m.detail).toMatch(/4-day streak/)
  })
  it('pushes a stretch problem once the target is hit', () => {
    const m = nextMission(dashboard({ solved_today: 3, active_today: true }), 3)
    expect(m.state).toBe('target-hit')
    expect(m.action?.href).toBe('https://cf/2B')
  })
  it('celebrates when everything is done', () => {
    const d = dashboard({ solved_today: 3 })
    d.daily_quests[0].completed = true
    expect(nextMission(d, 3).state).toBe('complete')
  })
})
