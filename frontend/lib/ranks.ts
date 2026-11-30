export type RankDef = { name: string; short: string; min: number; key: string }

export const RANKS: RankDef[] = [
  { name: 'Newbie', short: 'Newbie', min: 0, key: 'newbie' },
  { name: 'Pupil', short: 'Pupil', min: 1200, key: 'pupil' },
  { name: 'Specialist', short: 'Specialist', min: 1400, key: 'specialist' },
  { name: 'Expert', short: 'Expert', min: 1600, key: 'expert' },
  { name: 'Candidate Master', short: 'CM', min: 1900, key: 'cm' },
  { name: 'Master', short: 'Master', min: 2100, key: 'master' },
  { name: 'International Master', short: 'IM', min: 2300, key: 'im' },
  { name: 'Grandmaster', short: 'GM', min: 2400, key: 'gm' },
  { name: 'International Grandmaster', short: 'IGM', min: 2600, key: 'igm' },
  { name: 'Legendary Grandmaster', short: 'LGM', min: 3000, key: 'lgm' },
]

export function rankFor(rating: number | null | undefined): RankDef {
  const r = rating ?? 0
  let current = RANKS[0]
  for (const rank of RANKS) if (r >= rank.min) current = rank
  return current
}

export function nextRank(rating: number | null | undefined): RankDef | null {
  const idx = RANKS.indexOf(rankFor(rating))
  return RANKS[idx + 1] ?? null
}

/** CSS color variable for a rating (Codeforces rank colours, tuned per theme). */
export function rankColor(rating: number | null | undefined): string {
  if (rating == null) return 'var(--text-3)'
  return `var(--rank-${rankFor(rating).key})`
}

/** Progress (0..1) from the current rank floor toward the next rank. */
export function rankProgress(rating: number | null | undefined): number {
  const r = rating ?? 0
  const cur = rankFor(r)
  const next = nextRank(r)
  if (!next) return 1
  return Math.max(0, Math.min(1, (r - cur.min) / (next.min - cur.min)))
}
