'use client'

import { useMemo, useState } from 'react'
import { Badge, ErrorState, Meter, Panel, PageHeader, SkeletonPanel } from '../../../components/ui'
import { AchievementCard } from '../../../features/cards'
import { useApi } from '../../../hooks/useApi'
import { XP_SOURCES, fmt } from '../../../lib/format'
import type { Achievement, Dashboard } from '../../../lib/types'

const CATEGORIES: Record<string, string> = {
  volume: 'Volume', discipline: 'Discipline', mastery: 'Mastery', growth: 'Growth', breadth: 'Breadth', contests: 'Contests',
}

export default function AchievementsPage() {
  const ach = useApi<Achievement[]>('/api/me/achievements')
  const dash = useApi<Dashboard>('/api/me/dashboard')
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all')

  const groups = useMemo(() => {
    const out: Record<string, Achievement[]> = {}
    for (const a of ach.data ?? []) {
      if (filter === 'unlocked' && !a.unlocked) continue
      if (filter === 'locked' && a.unlocked) continue
      ;(out[a.category] ??= []).push(a)
    }
    return out
  }, [ach.data, filter])

  const unlocked = ach.data?.filter(a => a.unlocked).length ?? 0
  const p = dash.data?.progression
  const breakdown = p ? Object.entries(p.xp_breakdown).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : []

  return (
    <>
      <PageHeader title="Achievements" subtitle={ach.data ? `${unlocked} of ${ach.data.length} unlocked` : undefined}
        action={
          <div className="segmented" role="group" aria-label="Filter achievements">
            {(['all', 'unlocked', 'locked'] as const).map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)}</button>)}
          </div>
        } />
      <div className="grid grid-3">
        <div className="span-2 stack">
          {ach.loading ? <SkeletonPanel h={300} />
            : ach.error && !ach.data ? <Panel><ErrorState error={ach.error} onRetry={ach.refetch} /></Panel>
            : Object.entries(CATEGORIES).filter(([k]) => groups[k]?.length).map(([key, label]) => (
              <section key={key}>
                <div className="row-between" style={{ marginBottom: 10 }}>
                  <h2 className="panel-title">{label}</h2>
                  <span className="faint" style={{ fontSize: 12 }}>{groups[key].filter(a => a.unlocked).length}/{groups[key].length}</span>
                </div>
                <div className="ach-grid">{groups[key].map(a => <AchievementCard key={a.id} a={a} />)}</div>
              </section>
            ))}
        </div>
        <div className="stack">
          <Panel eyebrow="Level" title={p ? `Level ${p.level} · ${p.level_title}` : 'Level'}>
            {p ? (
              <div className="stack-sm">
                <div className="row" style={{ alignItems: 'baseline', gap: 8 }}><span className="big-num">{fmt(p.xp_total)}</span><span className="faint">total XP</span></div>
                <Meter value={p.level_xp} max={p.level_xp_needed} label="Level progress" />
                <span className="faint" style={{ fontSize: 12 }}>{fmt(p.level_xp_needed - p.level_xp)} XP to level {p.level + 1}</span>
              </div>
            ) : <SkeletonPanel lines={2} h={80} />}
          </Panel>
          <Panel eyebrow="Transparent scoring" title="Where your XP comes from">
            {breakdown.length ? breakdown.map(([k, v]) => (
              <div className="xp-row" key={k} title={XP_SOURCES[k]?.hint}>
                <div>
                  <div style={{ fontSize: 13 }}>{XP_SOURCES[k]?.label ?? k}</div>
                  <Meter value={v} max={breakdown[0][1]} size="sm" label={XP_SOURCES[k]?.label ?? k} />
                </div>
                <b>{fmt(v)}</b>
              </div>
            )) : <p className="muted">Solve problems to start earning XP.</p>}
            <p className="faint" style={{ fontSize: 12, marginTop: 14 }}>
              Every point is recalculated from your Codeforces history, so it is always reproducible. Re-solving a problem earns nothing.
            </p>
            {p && p.streak_shields > 0 && <div style={{ marginTop: 10 }}><Badge tone="accent" icon="shield">{p.streak_shields} streak shield{p.streak_shields > 1 ? 's' : ''} ready</Badge></div>}
          </Panel>
        </div>
      </div>
    </>
  )
}
