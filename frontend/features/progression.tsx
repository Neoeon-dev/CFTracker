'use client'

import Link from 'next/link'
import { Badge, Meter } from '../components/ui'
import { Icon } from '../components/ui/Icon'
import { fmt } from '../lib/format'
import { nextRank, rankColor, rankFor, rankProgress } from '../lib/ranks'
import type { Progression } from '../lib/types'

export function ProgressStrip({ p }: { p: Progression }) {
  const rating = p.rating
  const rank = rankFor(rating)
  const next = nextRank(rating)
  const target = p.target_rating
  const toTarget = target != null && rating != null ? Math.max(0, target - rating) : null

  return (
    <section className="panel progress-strip" aria-label="Progression">
      <div className="progress-cell">
        <span className="stat-label">Contest rating</span>
        <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
          <span className="big-num" style={{ color: rankColor(rating) }}>{rating ?? 'Unrated'}</span>
          <span className="rank-name" style={{ color: rankColor(rating) }}>{rating != null ? rank.name : ''}</span>
        </div>
        {next ? (
          <>
            <Meter value={rankProgress(rating)} max={1} color={`var(--rank-${next.key})`} label={`Progress to ${next.name}`} />
            <div className="cell-foot"><span>{fmt(next.min - (rating ?? 0))} to {next.name}</span><span>Peak {fmt(p.max_rating)}</span></div>
          </>
        ) : <div className="cell-foot"><span>Top rank reached</span></div>}
      </div>

      <div className="progress-cell">
        <span className="stat-label">Goal</span>
        {target ? (
          <>
            <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
              <span className="big-num" style={{ color: rankColor(target) }}>{target}</span>
              <span className="faint">{rankFor(target).name}</span>
            </div>
            <Meter value={rating ?? 0} max={target} label="Progress to goal" />
            <div className="cell-foot"><span>{toTarget ? `${fmt(toTarget)} to go` : 'Goal reached'}</span><Link className="link" href="/roadmap">Roadmap</Link></div>
          </>
        ) : (
          <>
            <span className="big-num faint">Not set</span>
            <Link className="link" href="/roadmap" style={{ fontSize: 13 }}>Set a target rating →</Link>
          </>
        )}
      </div>

      <div className="progress-cell">
        <span className="stat-label">Level {p.level} · {p.level_title}</span>
        <div className="row" style={{ alignItems: 'baseline', gap: 8 }}>
          <span className="big-num">{fmt(p.xp_total)}</span><span className="faint">XP</span>
        </div>
        <Meter value={p.level_xp} max={p.level_xp_needed} label={`Progress to level ${p.level + 1}`} />
        <div className="cell-foot"><span>{fmt(p.level_xp_needed - p.level_xp)} XP to level {p.level + 1}</span></div>
      </div>

      <div className="progress-cell">
        <span className="stat-label">Streak</span>
        <div className="row" style={{ alignItems: 'baseline', gap: 8 }}>
          <span className="big-num" style={{ color: p.current_streak ? 'var(--warn)' : undefined }}>{p.current_streak}</span>
          <span className="faint">day{p.current_streak === 1 ? '' : 's'}</span>
          {p.streak_shields > 0 && <Badge tone="accent" icon="shield" title="A shield absorbs one missed day">{p.streak_shields}</Badge>}
        </div>
        <div className="cell-foot">
          <span>{p.current_streak > 0 && !p.active_today ? 'Solve today to extend it' : p.active_today ? `${p.solved_today} solved today` : 'Start a new streak today'}</span>
          <span>Best {p.longest_streak}</span>
        </div>
      </div>
    </section>
  )
}

export function EstimateNote({ p }: { p: Progression }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      <Badge tone="estimate" icon="info" title={p.comfort_explanation}>Estimate</Badge>
      <span className="faint" style={{ fontSize: 12 }}>{p.comfort_explanation}</span>
    </span>
  )
}

export function NextAction({ text, href, external }: { text: string; href: string; external?: boolean }) {
  const inner = <>{text}<Icon name="arrow" size={16} /></>
  return external
    ? <a className="btn btn-primary btn-lg" href={href} target="_blank" rel="noreferrer">{inner}</a>
    : <Link className="btn btn-primary btn-lg" href={href}>{inner}</Link>
}
