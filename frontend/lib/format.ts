export const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'))

export function pct(value: number | null | undefined, digits = 0) {
  return value == null ? '—' : `${(value * 100).toFixed(digits)}%`
}

export function clampPct(progress: number, target: number) {
  if (target <= 0) return 0
  return Math.max(0, Math.min(100, (progress / target) * 100))
}

export function relativeTime(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return 'never'
  const s = Math.round((now - new Date(iso).getTime()) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}

export function shortDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  // Dates from the API are plain YYYY-MM-DD in the account's timezone: render without shifting.
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
}

export function signed(n: number) {
  return `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toLocaleString('en-US')}`
}

export function greeting(hour = new Date().getHours()) {
  if (hour < 5) return 'Late night grind'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export const VERDICT_LABEL: Record<string, string> = {
  OK: 'Accepted', WRONG_ANSWER: 'Wrong answer', TIME_LIMIT_EXCEEDED: 'Time limit', MEMORY_LIMIT_EXCEEDED: 'Memory limit',
  RUNTIME_ERROR: 'Runtime error', COMPILATION_ERROR: 'Compilation error', IDLENESS_LIMIT_EXCEEDED: 'Idleness limit',
  CHALLENGED: 'Hacked', SKIPPED: 'Skipped', TESTING: 'Testing', PARTIAL: 'Partial',
}

export const XP_SOURCES: Record<string, { label: string; hint: string }> = {
  base: { label: 'Problems solved', hint: 'Scaled by difficulty; each problem counts once.' },
  stretch: { label: 'Stretch solves', hint: 'Problems 100+ above your comfort level at the time.' },
  record: { label: 'Personal records', hint: 'Beating your hardest solve.' },
  new_topic: { label: 'New topics', hint: 'First solve with a tag.' },
  weak_topic: { label: 'Weak-topic training', hint: 'Solves in your least-practised fundamentals.' },
  active_day: { label: 'Active days', hint: '+10 per day you practise.' },
  daily_goal: { label: 'Daily goals', hint: 'Days you hit your daily target.' },
  streak: { label: 'Streaks', hint: 'Back-to-back practice days.' },
  comeback: { label: 'Comebacks', hint: 'Returning after a break.' },
  weekly: { label: 'Weekly goals', hint: 'Volume, consistency and stretch weeks.' },
  contest: { label: 'Contests', hint: 'Rated participation, bonus when rating rises.' },
  challenge: { label: 'Challenges', hint: 'Completed community challenges.' },
}
