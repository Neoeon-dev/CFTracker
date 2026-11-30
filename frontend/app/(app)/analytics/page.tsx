'use client'

import { useState } from 'react'
import { ColumnChart, HBars, Heatmap, RatingChart, difficultyColor } from '../../../components/charts'
import { Badge, EmptyState, ErrorState, Panel, PageHeader, SkeletonPanel, Stat } from '../../../components/ui'
import { useApi } from '../../../hooks/useApi'
import { VERDICT_LABEL, fmt, pct, shortDate, signed } from '../../../lib/format'
import { rankColor } from '../../../lib/ranks'
import type { Analytics, Success } from '../../../lib/types'

function Delta({ cur, prev, suffix = '' }: { cur: number | null; prev: number | null; suffix?: string }) {
  if (cur == null || prev == null || prev === 0) return <span className="faint">vs previous 30 days: —</span>
  const d = cur - prev
  return <span className={d > 0 ? 'delta-up' : d < 0 ? 'delta-down' : 'faint'}>{signed(d)}{suffix} vs previous 30 days</span>
}

const VERDICT_COLORS: Record<string, string> = {
  OK: 'var(--good)', WRONG_ANSWER: 'var(--bad)', TIME_LIMIT_EXCEEDED: 'var(--warn)', RUNTIME_ERROR: 'var(--rank-cm)',
  MEMORY_LIMIT_EXCEEDED: 'var(--rank-expert)', COMPILATION_ERROR: 'var(--text-3)',
}

function SuccessPanel({ s, s30 }: { s: Success; s30: Success }) {
  const [range, setRange] = useState<'30d' | 'all'>('30d')
  const cur = range === '30d' ? s30 : s
  const top = cur.verdicts.slice(0, 5)
  const other = cur.verdicts.slice(5).reduce((n, v) => n + v.count, 0)
  return (
    <Panel eyebrow="Measured" title="Submission success"
      action={<div className="segmented" role="group" aria-label="Range">
        <button aria-pressed={range === '30d'} onClick={() => setRange('30d')}>30 days</button>
        <button aria-pressed={range === 'all'} onClick={() => setRange('all')}>All time</button>
      </div>}>
      {cur.submissions === 0 ? <EmptyState icon="code" title="No submissions in this range" /> : (
        <div className="stack">
          <div className="grid grid-3">
            <Stat label="Acceptance rate" value={pct(cur.acceptance_rate)} sub={`${fmt(cur.accepted)} / ${fmt(cur.submissions)}`} />
            <Stat label="First-try solves" value={pct(cur.first_try_rate)} sub="accepted on first submit" />
            <Stat label="Submissions" value={fmt(cur.submissions)} />
          </div>
          <div>
            <div className="verdict-bar" role="img" aria-label="Verdict breakdown">
              {top.map(v => <span key={v.verdict} title={`${VERDICT_LABEL[v.verdict] ?? v.verdict}: ${v.count}`}
                style={{ width: `${(v.count / cur.submissions) * 100}%`, background: VERDICT_COLORS[v.verdict] ?? 'var(--surface-3)' }} />)}
              {other > 0 && <span style={{ width: `${(other / cur.submissions) * 100}%`, background: 'var(--surface-3)' }} />}
            </div>
            <div className="row wrap" style={{ gap: '6px 14px', marginTop: 10 }}>
              {top.map(v => (
                <span key={v.verdict} className="row" style={{ gap: 6, fontSize: 12 }}>
                  <span className="dot" style={{ background: VERDICT_COLORS[v.verdict] ?? 'var(--surface-3)' }} />
                  <span className="muted">{VERDICT_LABEL[v.verdict] ?? v.verdict}</span>
                  <span className="tnum">{fmt(v.count)}</span>
                </span>
              ))}
              {other > 0 && <span className="row faint" style={{ gap: 6, fontSize: 12 }}>Other {fmt(other)}</span>}
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}

export default function AnalyticsPage() {
  const { data, error, loading, refetch } = useApi<Analytics>('/api/me/analytics')
  const [topicView, setTopicView] = useState<'mastery' | 'solved'>('mastery')

  if (loading) return <><PageHeader title="Analytics" /><div className="stack"><SkeletonPanel h={120} /><SkeletonPanel h={280} /><SkeletonPanel h={200} /></div></>
  if (error && !data) return <><PageHeader title="Analytics" /><Panel><ErrorState error={error} onRetry={refetch} /></Panel></>
  if (!data) return null

  const t = data.trends
  const r = data.records
  const topics = [...data.topics].filter(x => x.solved > 0 || x.fundamental)
    .sort((a, b) => topicView === 'mastery' ? b.mastery - a.mastery : b.solved - a.solved).slice(0, 14)

  return (
    <>
      <PageHeader title="Analytics" subtitle={<>Measured statistics come straight from your Codeforces history. Items marked <Badge tone="estimate">Estimate</Badge> are derived models.</>} />
      <div className="stack">
        <section className="panel panel-pad grid grid-4" aria-label="Last 30 days">
          <Stat label="Solved · 30 days" value={fmt(t.solved_30d)} sub={<Delta cur={t.solved_30d} prev={t.solved_prev_30d} />} />
          <Stat label="Avg difficulty · 30 days" value={t.avg_rating_30d ?? '—'} accent={rankColor(t.avg_rating_30d)}
            sub={<Delta cur={t.avg_rating_30d} prev={t.avg_rating_prev_30d} />} />
          <Stat label="Active days · 30 days" value={`${t.active_days_30d}/30`} sub={<span className="faint">consistency</span>} />
          <Stat label="Comfort level" value={<span className="row" style={{ gap: 8 }}>{data.estimate.comfort}<Badge tone="estimate">Estimate</Badge></span>}
            sub={<span className="faint" title={data.estimate.explanation}>{data.estimate.explanation}</span>} />
        </section>

        <Panel eyebrow="Measured" title="Contest rating" action={data.rating_history.length > 0 && <span className="faint" style={{ fontSize: 12 }}>{data.rating_history.length} rated contests</span>}>
          {data.rating_history.length >= 1
            ? <RatingChart points={data.rating_history} />
            : <EmptyState icon="analytics" title="No rated contests yet">Your rating history appears here after your first rated Codeforces contest.</EmptyState>}
        </Panel>

        <Panel eyebrow="Measured" title="Practice activity" action={<span className="faint" style={{ fontSize: 12 }}>last 12 months</span>}>
          <Heatmap days={data.activity} />
        </Panel>

        <div className="grid grid-2">
          <Panel eyebrow="Measured" title="Weekly solves">
            <ColumnChart label="Unique problems solved per week, last 26 weeks" valueLabel="solved" highlightLast
              data={data.weekly.map(w => ({ key: w.week, label: shortDate(w.week), value: w.solved,
                detail: `Week of ${shortDate(w.week)}${w.avg_rating ? ` · avg ${w.avg_rating}` : ''}` }))} />
          </Panel>
          <Panel eyebrow="Measured" title="Difficulty distribution">
            {data.difficulty.length
              ? <ColumnChart label="Solved problems by rating" valueLabel="solved"
                  data={data.difficulty.map(d => ({ key: String(d.rating), label: d.rating == null ? '?' : String(d.rating), value: d.count, detail: d.rating == null ? 'Unrated' : `Rated ${d.rating}` }))}
                  colorFor={i => difficultyColor(data.difficulty[i].rating)} />
              : <EmptyState icon="analytics" title="No solves yet" />}
          </Panel>
        </div>

        <div className="grid grid-2">
          <Panel eyebrow={<span className="row" style={{ gap: 6 }}>Topics <Badge tone="estimate">Estimate</Badge></span>} title="Topic mastery"
            action={<div className="segmented" role="group" aria-label="Sort topics">
              <button aria-pressed={topicView === 'mastery'} onClick={() => setTopicView('mastery')}>Mastery</button>
              <button aria-pressed={topicView === 'solved'} onClick={() => setTopicView('solved')}>Solved</button>
            </div>}>
            {topicView === 'mastery'
              ? <HBars rows={topics.map(x => ({ key: x.tag, label: x.tag, value: x.mastery, note: `${x.mastery} · ${x.solved}` }))} />
              : <HBars rows={topics.map(x => ({ key: x.tag, label: x.tag, value: x.solved, note: `${x.solved}${x.avg_rating ? ` · ~${x.avg_rating}` : ''}` }))} max={Math.max(1, ...topics.map(x => x.solved))} />}
            <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>
              Mastery (0–100) blends how many problems you&apos;ve solved in a topic (30 = full) with their average difficulty relative to your comfort level.
            </p>
          </Panel>
          <SuccessPanel s={data.success} s30={data.success_30d} />
        </div>

        <Panel eyebrow="Measured" title="Personal records">
          <div className="grid grid-3">
            <Stat label="Hardest solve" value={r.hardest_solve ? <a className="link" style={{ color: rankColor(r.hardest_solve.rating) }} target="_blank" rel="noreferrer"
              href={`https://codeforces.com/problemset/problem/${r.hardest_solve.contest_id}/${r.hardest_solve.problem_index}`}>{r.hardest_solve.rating}</a> : '—'}
              sub={r.hardest_solve ? `${r.hardest_solve.contest_id}${r.hardest_solve.problem_index} · ${r.hardest_solve.name}` : undefined} />
            <Stat label="Peak contest rating" value={r.peak_rating ?? '—'} accent={rankColor(r.peak_rating)}
              sub={r.best_contest_gain ? `Best gain ${signed(r.best_contest_gain.delta)} · ${r.best_contest_gain.contest_name}` : undefined} />
            <Stat label="Longest streak" value={`${r.longest_streak} days`} />
            <Stat label="Best day" value={r.best_day ? `${r.best_day.solved} solved` : '—'} sub={r.best_day ? shortDate(r.best_day.date, { month: 'short', day: 'numeric', year: 'numeric' }) : undefined} />
            <Stat label="Best week" value={r.best_week ? `${r.best_week.solved} solved` : '—'} sub={r.best_week ? `Week of ${shortDate(r.best_week.week, { month: 'short', day: 'numeric', year: 'numeric' })}` : undefined} />
            <Stat label="All-time acceptance" value={pct(data.success.acceptance_rate)} sub={`${fmt(data.success.submissions)} submissions`} />
          </div>
        </Panel>
      </div>
    </>
  )
}
