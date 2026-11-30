'use client'

import { useEffect, useState } from 'react'
import { HBars } from '../../../components/charts'
import { Badge, Button, EmptyState, ErrorState, Panel, PageHeader, SkeletonPanel } from '../../../components/ui'
import { RecItem, SolveRow } from '../../../features/cards'
import { EstimateNote } from '../../../features/progression'
import { SyncControl } from '../../../features/sync'
import { useApi } from '../../../hooks/useApi'
import { ApiError, get } from '../../../lib/api'
import { VERDICT_LABEL, pct, shortDate } from '../../../lib/format'
import type { Dashboard, SolvedProblem, Submission, SubmissionPage } from '../../../lib/types'

export default function PracticePage() {
  const { data, error, loading, refetch } = useApi<Dashboard>('/api/me/dashboard')

  return (
    <>
      <PageHeader title="Practice" subtitle="Problems picked for your level, your weak spots and your goal." action={<SyncControl />} />
      {loading ? <div className="stack"><SkeletonPanel h={300} /><SkeletonPanel /></div>
        : error && !data ? <Panel><ErrorState error={error} onRetry={refetch} /></Panel>
        : data && (
          <div className="stack">
            <div className="grid grid-3">
              <Panel eyebrow="Recommended" title="Today's problem set" className="span-2"
                action={<Badge tone="neutral">Rotates daily</Badge>}>
                {data.recommendations.length
                  ? <div className="stack-sm">{data.recommendations.map(r => <RecItem key={`${r.contest_id}${r.problem_index}`} rec={r} detailed />)}</div>
                  : <EmptyState icon="practice" title={data.recommendations_available ? 'Nothing left in range' : 'Problem catalogue loading'}>
                      {data.recommendations_available ? 'You have solved everything near your level.' : 'The Codeforces problemset is being imported. Refresh shortly.'}
                    </EmptyState>}
              </Panel>
              <div className="stack">
                <Panel eyebrow="Your level" title={`Comfort ${data.progression.comfort_rating}`}>
                  <EstimateNote p={data.progression} />
                  <div className="stack-sm" style={{ marginTop: 14, fontSize: 13 }}>
                    <div className="row-between"><span className="muted">Warm-up</span><span className="mono">{data.progression.comfort_rating - 200}–{data.progression.comfort_rating}</span></div>
                    <div className="row-between"><span className="muted">Practice</span><span className="mono">{data.progression.comfort_rating - 100}–{data.progression.comfort_rating + 100}</span></div>
                    <div className="row-between"><span className="muted">Stretch</span><span className="mono">{data.progression.comfort_rating + 100}–{data.progression.comfort_rating + 300}</span></div>
                  </div>
                </Panel>
                <Panel eyebrow="Weak topics" title="Train these next">
                  {data.weak_topics.length ? (
                    <>
                      <HBars rows={data.weak_topics.map(t => ({
                        key: t.tag, label: t.tag, value: t.share * 100,
                        note: `${t.solved} · ${pct(t.share)}`,
                      }))} max={Math.max(15, ...data.weak_topics.map(t => (t.expected_share ?? 0) * 100))} />
                      <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>
                        Share of your solves in each topic{data.weak_topics[0].expected_share != null
                          ? `, versus how often it appears at your level (e.g. ${data.weak_topics[0].tag}: ${pct(data.weak_topics[0].expected_share)} of problems).`
                          : '.'}
                      </p>
                    </>
                  ) : <p className="muted">Solve a few problems to see your weak topics.</p>}
                </Panel>
              </div>
            </div>
            <div className="grid grid-2">
              <DayBrowser today={data.today} />
              <SubmissionHistory />
            </div>
          </div>
        )}
    </>
  )
}

function DayBrowser({ today }: { today: string }) {
  const [day, setDay] = useState(today)
  const { data, error, loading, refetch } = useApi<SolvedProblem[]>(`/api/me/days/${day}`)
  return (
    <Panel eyebrow="Practice log" title={day === today ? 'Today' : shortDate(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
      action={<input className="input" type="date" value={day} max={today} onChange={e => e.target.value && setDay(e.target.value)} style={{ width: 150, height: 30 }} aria-label="Choose day" />}>
      {loading ? <SkeletonPanel lines={3} h={120} />
        : error ? <ErrorState error={error} onRetry={refetch} />
        : data?.length ? <div>{data.map(p => <SolveRow key={`${p.contest_id}${p.problem_index}`} p={p} />)}</div>
        : <EmptyState icon="calendar" title="No solves this day">Pick another date to review your history.</EmptyState>}
    </Panel>
  )
}

function SubmissionHistory() {
  const [items, setItems] = useState<Submission[]>([])
  const [cursor, setCursor] = useState<number | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  async function more(reset = false) {
    setBusy(true)
    setError(null)
    try {
      const page = await get<SubmissionPage>(`/api/me/submissions?limit=20${!reset && cursor ? `&cursor=${cursor}` : ''}`)
      setItems(prev => (reset ? page.items : [...prev, ...page.items]))
      setCursor(page.next_cursor)
      setDone(page.next_cursor == null)
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('Could not load submissions', 0, 'error'))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { void more(true) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Panel eyebrow="History" title="Recent submissions">
      {error && !items.length ? <ErrorState error={error} onRetry={() => more(true)} />
        : !items.length && busy ? <SkeletonPanel lines={4} h={120} />
        : !items.length ? <EmptyState icon="code" title="No submissions yet">Sync after you submit on Codeforces.</EmptyState>
        : (
          <>
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Problem</th><th>Verdict</th><th className="num">When</th></tr></thead>
                <tbody>
                  {items.map(s => (
                    <tr key={s.id}>
                      <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.url ? <a className="link" href={s.url} target="_blank" rel="noreferrer">{s.contest_id}{s.problem_index}</a> : '—'}
                        <span className="muted"> {s.name}</span>
                      </td>
                      <td><Badge tone={s.verdict === 'OK' ? 'good' : s.verdict === 'TESTING' ? 'neutral' : 'bad'}>{VERDICT_LABEL[s.verdict] ?? s.verdict}</Badge></td>
                      <td className="num faint">{new Date(s.submitted_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!done && <div style={{ marginTop: 12 }}><Button size="sm" onClick={() => more()} loading={busy}>Load more</Button></div>}
          </>
        )}
    </Panel>
  )
}
