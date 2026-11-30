'use client'

import { Badge, Meter } from '../components/ui'
import { ChallengeIcon, Icon } from '../components/ui/Icon'
import { difficultyColor } from '../components/charts'
import { shortDate } from '../lib/format'
import type { Achievement, Challenge, Quest, Recommendation, SolvedProblem } from '../lib/types'

export function QuestItem({ quest }: { quest: Quest }) {
  return (
    <div className={`quest ${quest.completed ? 'done' : ''}`}>
      <span className="quest-check" aria-hidden="true"><Icon name="check" size={13} strokeWidth={2.5} /></span>
      <div style={{ minWidth: 0 }}>
        <div className="quest-title">{quest.title}<span className="sr-only">{quest.completed ? ' (completed)' : ''}</span></div>
        <div className="quest-desc">{quest.description}</div>
      </div>
      <div className="quest-right">
        <span className="quest-xp">+{quest.reward_xp} XP</span>
        <span style={{ width: 72 }}><Meter value={quest.progress} max={quest.target} size="sm" tone={quest.completed ? 'good' : 'accent'} label={quest.title} /></span>
      </div>
    </div>
  )
}

const SLOT_LABEL: Record<Recommendation['slot'], string> = {
  warmup: 'Warm-up', focus: 'Weak topic', stretch: 'Stretch', revisit: 'Unfinished', practice: 'Practice',
}

export function RecItem({ rec, detailed = false }: { rec: Recommendation; detailed?: boolean }) {
  return (
    <a className={`rec ${detailed ? 'rec-detailed' : ''}`} href={rec.url} target="_blank" rel="noreferrer">
      <span className="rec-rating" style={{ color: difficultyColor(rec.rating) }}>{rec.rating}</span>
      <span style={{ minWidth: 0 }}>
        <span className="rec-slot">{SLOT_LABEL[rec.slot]}</span>
        <span className="rec-name" style={{ display: 'block' }}>{rec.contest_id}{rec.problem_index} · {rec.name}</span>
        {detailed ? (
          <>
            <ul className="rec-reasons">{rec.reasons.map(r => <li key={r}>{r}</li>)}</ul>
            <span className="row wrap" style={{ marginTop: 8 }}>
              {rec.tags.slice(0, 5).map(t => <span className="tag" key={t}>{t}</span>)}
              <span className="faint" style={{ fontSize: 12 }}>{rec.solved_count.toLocaleString()} solvers</span>
            </span>
          </>
        ) : <span className="rec-why">{rec.reasons[0]}</span>}
      </span>
      <span className="rec-go"><Icon name="external" size={16} /></span>
    </a>
  )
}

export function SolveRow({ p }: { p: SolvedProblem }) {
  return (
    <a className="solve-row" href={p.url} target="_blank" rel="noreferrer">
      <span className="rating-pill" style={{ color: difficultyColor(p.rating) }}>{p.rating ?? '—'}</span>
      <span style={{ minWidth: 0 }}>
        <span className="solve-name" style={{ display: 'block' }}>{p.contest_id}{p.problem_index} · {p.name}</span>
        <span className="faint" style={{ fontSize: 12 }}>{p.tags.slice(0, 4).join(' · ') || 'no tags'}</span>
      </span>
      <span className="quest-xp">+{p.xp} XP</span>
    </a>
  )
}

const RULE_LABEL: Record<string, string> = { solve_count: 'Solve count', practice_days: 'Practice days', hardest_rating: 'Hardest rating' }

export function ChallengeCard({ c }: { c: Challenge }) {
  return (
    <article className={`panel panel-pad challenge-card ${c.completed ? 'done' : ''}`}>
      <div className="row-between">
        <div className="row" style={{ gap: 12, minWidth: 0 }}>
          <span className="challenge-icon"><ChallengeIcon icon={c.icon} /></span>
          <div style={{ minWidth: 0 }}>
            <h3>{c.title}</h3>
            <span className="faint" style={{ fontSize: 12 }}>
              {RULE_LABEL[c.rule_type] ?? c.rule_type} · {c.starts_on ? shortDate(c.starts_on) : 'Open'} → {c.ends_on ? shortDate(c.ends_on) : 'no end'}
            </span>
          </div>
        </div>
        {c.completed ? <Badge tone="good" icon="check">Cleared</Badge> : <Badge tone="accent">+{c.reward_xp} XP</Badge>}
      </div>
      <p>{c.description}</p>
      <div className="stack-sm">
        <Meter value={c.progress} max={c.target} tone={c.completed ? 'good' : 'accent'} label={c.title} />
        <span className="faint tnum" style={{ fontSize: 12 }}>{c.progress.toLocaleString()} / {c.target.toLocaleString()}</span>
      </div>
    </article>
  )
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']

export function AchievementCard({ a }: { a: Achievement }) {
  return (
    <article className={`ach ${a.unlocked ? 'unlocked' : 'locked'}`}>
      <div className="row-between">
        <span className="ach-medal">{a.unlocked ? ROMAN[a.tier] : <Icon name="lock" size={15} />}</span>
        {a.unlocked ? <Badge tone="good" icon="check">Unlocked</Badge> : <span className="faint tnum" style={{ fontSize: 12 }}>{a.progress.toLocaleString()} / {a.target.toLocaleString()}</span>}
      </div>
      <div>
        <h3>{a.title}</h3>
        <p>{a.description}</p>
      </div>
      {!a.unlocked && <Meter value={a.progress} max={a.target} size="sm" label={a.title} />}
    </article>
  )
}
