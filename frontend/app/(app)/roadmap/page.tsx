'use client'

import { useState, type FormEvent } from 'react'
import { useAccount } from '../../../components/auth/AccountContext'
import { Badge, Button, ErrorState, Meter, Panel, PageHeader, SkeletonPanel, useToast } from '../../../components/ui'
import { Icon } from '../../../components/ui/Icon'
import { invalidate, useApi } from '../../../hooks/useApi'
import { ApiError, patch } from '../../../lib/api'
import { fmt } from '../../../lib/format'
import { RANKS, nextRank, rankColor, rankFor } from '../../../lib/ranks'
import type { Dashboard } from '../../../lib/types'

export default function RoadmapPage() {
  const { account, refresh } = useAccount()
  const toast = useToast()
  const { data, error, loading, refetch } = useApi<Dashboard>('/api/me/dashboard')
  const [goal, setGoal] = useState(String(account.target_rating ?? ''))
  const [saving, setSaving] = useState(false)

  async function saveGoal(e: FormEvent) {
    e.preventDefault()
    const n = Number(goal)
    if (goal && (!Number.isInteger(n) || n < 800 || n > 4000)) return toast('Target rating must be between 800 and 4000.', 'bad')
    setSaving(true)
    try {
      await patch('/api/me', goal ? { target_rating: n } : { clear_target_rating: true })
      await refresh()
      invalidate('/api/me/dashboard')
      toast(goal ? `Goal set to ${n}.` : 'Goal cleared.', 'good')
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save goal.', 'bad')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <><PageHeader title="Road to mastery" /><SkeletonPanel h={500} /></>
  if (error && !data) return <><PageHeader title="Road to mastery" /><Panel><ErrorState error={error} onRetry={refetch} /></Panel></>
  if (!data) return null

  const p = data.progression
  const rating = p.rating
  const peak = p.max_rating ?? rating ?? 0
  const current = rankFor(rating)
  const next = nextRank(rating)
  const target = account.target_rating

  return (
    <>
      <PageHeader title="Road to mastery" subtitle="Every Codeforces rank, where you stand, and what the next step takes." />
      <div className="grid grid-3">
        <Panel className="span-2" eyebrow="Codeforces ranks" title="Your journey">
          <div className="roadmap">
            {RANKS.map((r, i) => {
              const upper = RANKS[i + 1]?.min
              const isCurrent = rating != null && r.key === current.key
              const done = !isCurrent && peak >= (upper ?? Infinity) || (rating != null && upper != null && rating >= upper)
              const isNext = next?.key === r.key
              const isGoal = target != null && target >= r.min && (upper == null || target < upper)
              const state = isCurrent ? 'current' : done ? 'done' : isNext ? 'next' : 'locked'
              return (
                <div key={r.key} className={`road-step ${state}`} style={{ ['--step-color' as string]: `var(--rank-${r.key})` }}>
                  <span className="road-node">{done ? <Icon name="check" size={14} strokeWidth={2.5} /> : isCurrent ? <Icon name="target" size={14} /> : null}</span>
                  <div className="road-body">
                    <div className="row wrap" style={{ gap: 8 }}>
                      <span className="road-title" style={{ color: state === 'locked' ? undefined : rankColor(r.min) }}>{r.name}</span>
                      <span className="faint mono" style={{ fontSize: 12 }}>{r.min}{upper ? `–${upper - 1}` : '+'}</span>
                      {isCurrent && <Badge tone="accent">You are here</Badge>}
                      {isNext && <Badge>Next</Badge>}
                      {isGoal && <Badge tone="good" icon="target">Goal</Badge>}
                      {peak >= r.min && !isCurrent && !done && <Badge tone="neutral">Reached before</Badge>}
                    </div>
                    {isCurrent && upper != null && (
                      <div className="stack-sm" style={{ maxWidth: 420 }}>
                        <Meter value={(rating ?? 0) - r.min} max={upper - r.min} color={`var(--rank-${RANKS[i + 1].key})`} label={`Progress to ${RANKS[i + 1].name}`} />
                        <span className="faint" style={{ fontSize: 12 }}>{fmt(upper - (rating ?? 0))} rating to {RANKS[i + 1].name}</span>
                      </div>
                    )}
                    {isNext && (
                      <span className="muted" style={{ fontSize: 13 }}>
                        Practise problems around {Math.max(800, r.min - 100)}–{r.min + 200} and compete regularly. Stretch solves above your comfort level ({p.comfort_rating}) are how you close the gap.
                      </span>
                    )}
                  </div>
                  <span className="faint" style={{ fontSize: 12 }}>{state === 'done' ? 'Cleared' : ''}</span>
                </div>
              )
            })}
          </div>
        </Panel>

        <div className="stack">
          <Panel eyebrow="Now" title={rating != null ? `${current.name} · ${rating}` : 'Unrated'}>
            <div className="stack-sm" style={{ fontSize: 13 }}>
              <div className="row-between"><span className="muted">Peak rating</span><span className="mono" style={{ color: rankColor(p.max_rating) }}>{p.max_rating ?? '—'}</span></div>
              <div className="row-between"><span className="muted">Comfort level <Badge tone="estimate">est.</Badge></span><span className="mono">{p.comfort_rating}</span></div>
              <div className="row-between"><span className="muted">Problems solved</span><span className="mono">{fmt(p.total_solved)}</span></div>
              {rating == null && <p className="faint">Compete in a rated contest to get on the board. Your practice progress still counts here.</p>}
            </div>
          </Panel>
          <Panel eyebrow="Personal goal" title="Target rating">
            <form className="stack-sm" onSubmit={saveGoal}>
              <div className="row">
                <input className="input" inputMode="numeric" value={goal} placeholder="e.g. 1600" aria-label="Target rating"
                  onChange={e => setGoal(e.target.value.replace(/\D/g, ''))} />
                <Button variant="primary" type="submit" loading={saving}>Save</Button>
              </div>
              {target != null && (
                <>
                  <span style={{ fontSize: 13 }}>
                    <span style={{ color: rankColor(target), fontWeight: 600 }}>{rankFor(target).name}</span>
                    <span className="muted"> · {rating != null && rating >= target ? 'reached. Set a new one?' : `${fmt(target - (rating ?? 0))} to go`}</span>
                  </span>
                  <Meter value={rating ?? 0} max={target} label="Progress to target" />
                </>
              )}
              <div className="row wrap" style={{ marginTop: 4 }}>
                {RANKS.filter(r => r.min > (rating ?? 0)).slice(0, 3).map(r => (
                  <button type="button" key={r.key} className="btn btn-ghost btn-sm" onClick={() => setGoal(String(r.min))}>
                    <span className="dot" style={{ background: `var(--rank-${r.key})` }} />{r.short} {r.min}
                  </button>
                ))}
              </div>
            </form>
          </Panel>
        </div>
      </div>
    </>
  )
}
