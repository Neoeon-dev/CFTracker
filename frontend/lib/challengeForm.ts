import type { AdminChallenge, ChallengeRule } from './types'

export type ChallengeForm = {
  slug: string
  title: string
  description: string
  icon: string
  reward_xp: string
  starts_on: string
  ends_on: string
  type: ChallengeRule['type']
  target: string
  min_rating: string
  max_rating: string
  tags_any: string
  tags_all: string
  contest_ids: string
  active: boolean
  is_template: boolean
}

export const emptyForm = (): ChallengeForm => ({
  slug: '', title: '', description: '', icon: 'trophy', reward_xp: '200', starts_on: '', ends_on: '',
  type: 'solve_count', target: '5', min_rating: '', max_rating: '', tags_any: '', tags_all: '', contest_ids: '',
  active: true, is_template: false,
})

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
}

const list = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)

/** Validates the form and builds the API payload. Returns field errors instead of throwing. */
export function formToPayload(f: ChallengeForm): { payload?: Record<string, unknown>; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const int = (v: string, field: string, min: number, max: number) => {
    if (v === '') return undefined
    const n = Number(v)
    if (!Number.isInteger(n) || n < min || n > max) errors[field] = `Must be a whole number from ${min} to ${max}.`
    return n
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(f.slug) || f.slug.length < 3) errors.slug = 'Lowercase letters, digits and dashes (3+ chars).'
  if (f.title.trim().length < 3) errors.title = 'At least 3 characters.'
  if (f.description.trim().length < 3) errors.description = 'At least 3 characters.'
  const reward = int(f.reward_xp, 'reward_xp', 0, 5000)
  const target = int(f.target, 'target', 1, 10000)
  if (target === undefined) errors.target = 'Required.'
  const minR = int(f.min_rating, 'min_rating', 0, 4000)
  const maxR = int(f.max_rating, 'max_rating', 0, 4000)
  if (minR !== undefined && maxR !== undefined && minR > maxR) errors.max_rating = 'Must be at least the minimum.'
  if (f.starts_on && f.ends_on && f.ends_on < f.starts_on) errors.ends_on = 'Must be on or after the start date.'
  const contestIds = list(f.contest_ids).map(Number)
  if (contestIds.some(n => !Number.isInteger(n) || n <= 0)) errors.contest_ids = 'Comma-separated contest numbers.'
  if (Object.keys(errors).length) return { errors }

  const filters: ChallengeRule['filters'] = {}
  if (minR !== undefined) filters.min_rating = minR
  if (maxR !== undefined) filters.max_rating = maxR
  if (list(f.tags_any).length) filters.tags_any = list(f.tags_any)
  if (list(f.tags_all).length) filters.tags_all = list(f.tags_all)
  if (contestIds.length) filters.contest_ids = contestIds
  return {
    errors,
    payload: {
      slug: f.slug, title: f.title.trim(), description: f.description.trim(), icon: f.icon, reward_xp: reward ?? 0,
      starts_on: f.starts_on || null, ends_on: f.ends_on || null,
      definition: { type: f.type, target, filters }, active: f.active, is_template: f.is_template,
    },
  }
}

export function challengeToForm(c: Pick<AdminChallenge, 'slug' | 'title' | 'description' | 'icon' | 'reward_xp' | 'starts_on' | 'ends_on' | 'definition' | 'active' | 'is_template'>): ChallengeForm {
  const f = c.definition.filters ?? {}
  return {
    slug: c.slug, title: c.title, description: c.description, icon: c.icon, reward_xp: String(c.reward_xp),
    starts_on: c.starts_on ?? '', ends_on: c.ends_on ?? '', type: c.definition.type, target: String(c.definition.target),
    min_rating: f.min_rating != null ? String(f.min_rating) : '', max_rating: f.max_rating != null ? String(f.max_rating) : '',
    tags_any: (f.tags_any ?? []).join(', '), tags_all: (f.tags_all ?? []).join(', '), contest_ids: (f.contest_ids ?? []).join(', '),
    active: c.active, is_template: c.is_template,
  }
}

/** Parses the JSON editor; accepts the same shape the API takes. */
export function jsonToForm(text: string): { form?: ChallengeForm; error?: string } {
  try {
    const raw = JSON.parse(text)
    if (!raw || typeof raw !== 'object' || !raw.definition) return { error: 'Expected an object with a "definition".' }
    return { form: challengeToForm({ active: true, is_template: false, icon: 'trophy', reward_xp: 100, starts_on: null, ends_on: null, ...raw }) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Invalid JSON' }
  }
}
