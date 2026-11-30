import type { Dashboard, Recommendation } from './types'

export type Mission = {
  headline: string
  emphasis?: string
  detail: string
  action: { label: string; href: string; external: boolean } | null
  state: 'no-data' | 'in-progress' | 'target-hit' | 'complete'
}

function pick(recs: Recommendation[], order: Recommendation['slot'][]) {
  for (const slot of order) {
    const r = recs.find(x => x.slot === slot)
    if (r) return r
  }
  return recs[0]
}

/** The single most useful thing to do right now, derived from the dashboard. */
export function nextMission(d: Dashboard, dailyGoal: number): Mission {
  const p = d.progression
  if (!d.has_data) {
    return {
      state: 'no-data', headline: 'Sync your Codeforces history to get your first mission.',
      detail: 'We need your submissions to set your level, quests and recommendations.', action: null,
    }
  }
  const remaining = Math.max(0, dailyGoal - p.solved_today)
  const stretch = d.daily_quests.find(q => q.id === 'stretch')

  if (remaining > 0) {
    const rec = pick(d.recommendations, p.solved_today === 0 ? ['revisit', 'warmup', 'focus', 'practice'] : ['focus', 'stretch', 'practice', 'warmup'])
    return {
      state: 'in-progress',
      headline: p.solved_today === 0 ? `Start today's run: solve ${remaining} problem${remaining === 1 ? '' : 's'}.` : `${remaining} more to hit today's target.`,
      emphasis: `${remaining}`,
      detail: p.current_streak > 0 && !p.active_today
        ? `Keep your ${p.current_streak}-day streak alive: one solve today extends it.`
        : p.solved_today === 0 ? 'Open with a warm-up, then work toward a stretch problem.' : 'Keep the momentum: try a focus-topic problem next.',
      action: rec ? { label: `Solve ${rec.contest_id}${rec.problem_index} · ${rec.rating}`, href: rec.url, external: true } : { label: 'Browse practice', href: '/practice', external: false },
    }
  }
  if (stretch && !stretch.completed) {
    const rec = pick(d.recommendations, ['stretch'])
    return {
      state: 'target-hit', headline: 'Target hit. Now push your ceiling.',
      detail: `One problem rated ${p.comfort_rating + 100}+ earns stretch XP and moves your level up.`,
      action: rec?.slot === 'stretch' ? { label: `Try ${rec.contest_id}${rec.problem_index} · ${rec.rating}`, href: rec.url, external: true } : { label: 'Find a stretch problem', href: '/practice', external: false },
    }
  }
  return {
    state: 'complete', headline: "Today's mission is complete.",
    detail: 'Great work. Rest, upsolve a contest, or review what you solved today.',
    action: { label: 'Review analytics', href: '/analytics', external: false },
  }
}
