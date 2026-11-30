'use client'

import Link from 'next/link'
import { useAccount } from '../../../components/auth/AccountContext'
import { Badge, ButtonLink, EmptyState, ErrorState, Meter, Panel, Ring, SkeletonPanel } from '../../../components/ui'
import { Icon } from '../../../components/ui/Icon'
import { ChallengeCard, QuestItem, RecItem, SolveRow } from '../../../features/cards'
import { EstimateNote, NextAction, ProgressStrip } from '../../../features/progression'
import { SyncControl, useSync } from '../../../features/sync'
import { useApi } from '../../../hooks/useApi'
import { greeting } from '../../../lib/format'
import { nextMission } from '../../../lib/mission'
import type { Dashboard } from '../../../lib/types'

export default function OverviewPage() {
  const { account } = useAccount()
  const { data, error, loading, refetch } = useApi<Dashboard>('/api/me/dashboard')
  const { sync, syncing } = useSync()
  const name = account.display_name || account.identity?.handle

  const header = (
    <header className="page-header">
      <div>
        <h1>{greeting()}{name ? `, ${name}` : ''}</h1>
        <p className="page-sub">{data ? new Date(data.today + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }) : ' '}</p>
      </div>
      <SyncControl />
    </header>
  )

  if (loading) return <>{header}<div className="stack"><SkeletonPanel h={260} /><SkeletonPanel h={120} /><div className="grid grid-2"><SkeletonPanel /><SkeletonPanel /></div></div></>
  if (error && !data) return <>{header}<Panel><ErrorState error={error} onRetry={refetch} /></Panel></>
  if (!data) return null

  const p = data.progression
  const mission = nextMission(data, account.daily_goal)
  const dailyDone = data.daily_quests.filter(q => q.completed).length

  return (
    <>
      {header}
      {account.identity?.sync_status === 'failed' && (
        <div className="banner banner-bad" style={{ marginBottom: 16 }} role="alert">
          <Icon name="alert" size={16} /><span className="grow">Last sync failed: {account.identity.sync_error ?? 'unknown error'}.</span>
        </div>
      )}

      <div className="stack">
        {/* Today's mission */}
        <section className="panel mission" aria-labelledby="mission-title">
          <div className="mission-main">
            <div className="row-between">
              <p className="eyebrow">Today&apos;s mission</p>
              <Badge tone={dailyDone === data.daily_quests.length ? 'good' : 'neutral'}>{dailyDone}/{data.daily_quests.length} quests</Badge>
            </div>
            <h2 id="mission-title" className="mission-headline">{mission.headline}</h2>
            {data.has_data ? (
              <div className="mission-target">
                <Ring value={p.solved_today} max={account.daily_goal} label="Daily target">
                  <div><div className="big-num">{p.solved_today}</div><div className="faint" style={{ fontSize: 11 }}>of {account.daily_goal}</div></div>
                </Ring>
                <div className="mission-meta">
                  <div className="stat"><span className="stat-label">Recommended difficulty</span><strong style={{ fontSize: 16 }} className="tnum">{p.comfort_rating}–{p.comfort_rating + 200}</strong></div>
                  <div className="stat"><span className="stat-label">Comfort level</span><strong style={{ fontSize: 16 }} className="tnum">{p.comfort_rating} <Badge tone="estimate" title={p.comfort_explanation}>est.</Badge></strong></div>
                  <p className="muted" style={{ fontSize: 13, gridColumn: '1 / -1' }}>{mission.detail}</p>
                </div>
              </div>
            ) : <p className="muted">{mission.detail}</p>}
            <div className="quest-list">{data.daily_quests.map(q => <QuestItem key={q.id} quest={q} />)}</div>
            <div>
              {mission.action
                ? <NextAction text={mission.action.label} href={mission.action.href} external={mission.action.external} />
                : <button className="btn btn-primary btn-lg" onClick={sync} disabled={syncing}><Icon name="sync" size={16} />{syncing ? 'Syncing…' : 'Sync now'}</button>}
            </div>
          </div>

          <div className="mission-side">
            <div className="row-between">
              <p className="eyebrow">Picked for you today</p>
              <Link className="link" href="/practice" style={{ fontSize: 12.5 }}>All practice →</Link>
            </div>
            {data.recommendations.length > 0
              ? <div className="stack-sm">{data.recommendations.map(r => <RecItem key={`${r.contest_id}${r.problem_index}`} rec={r} />)}</div>
              : <EmptyState icon="practice" title={data.recommendations_available ? 'Nothing left in range' : 'Problem catalogue loading'}>
                  {data.recommendations_available ? 'You have solved everything near your level. Impressive.' : 'Recommendations appear once the Codeforces problemset has been imported. Refresh in a minute.'}
                </EmptyState>}
            {data.weak_topics.length > 0 && (
              <div className="row wrap" style={{ marginTop: 'auto', paddingTop: 8 }}>
                <span className="faint" style={{ fontSize: 12 }}>Focus topics:</span>
                {data.weak_topics.map(t => <span className="tag" key={t.tag}>{t.tag}</span>)}
              </div>
            )}
          </div>
        </section>

        <ProgressStrip p={p} />

        <div className="grid grid-3">
          <Panel eyebrow="This week" title="Weekly goals" className="span-2">
            <div className="quest-list">{data.weekly_quests.map(q => <QuestItem key={q.id} quest={q} />)}</div>
          </Panel>
          <Panel eyebrow="Next milestone" title={data.next_milestone?.title ?? 'All unlocked'}
            action={<Link className="link" href="/achievements" style={{ fontSize: 12.5 }}>All</Link>}>
            {data.next_milestone ? (
              <div className="stack-sm">
                <div className="milestone">
                  <span className="milestone-icon"><Icon name="achievements" /></span>
                  <span className="muted" style={{ fontSize: 13 }}>{data.next_milestone.description}</span>
                </div>
                <Meter value={data.next_milestone.progress} max={data.next_milestone.target} label={data.next_milestone.title} />
                <span className="faint tnum" style={{ fontSize: 12 }}>{data.next_milestone.progress.toLocaleString()} / {data.next_milestone.target.toLocaleString()}</span>
              </div>
            ) : <p className="muted">Every achievement unlocked. Legendary.</p>}
          </Panel>
        </div>

        {data.challenges.length > 0 && (
          <div>
            <div className="row-between" style={{ marginBottom: 12 }}>
              <h2 className="panel-title">Live challenges</h2>
              <Link className="link" href="/challenges" style={{ fontSize: 12.5 }}>All challenges →</Link>
            </div>
            <div className="grid grid-3">{data.challenges.slice(0, 3).map(c => <ChallengeCard key={c.id} c={c} />)}</div>
          </div>
        )}

        <div className="grid grid-2">
          <Panel eyebrow="Today" title="Solved today" action={<span className="faint" style={{ fontSize: 12 }}>{data.timezone}</span>}>
            {data.today_solves.length > 0
              ? <div>{data.today_solves.map(s => <SolveRow key={`${s.contest_id}${s.problem_index}`} p={s} />)}</div>
              : <EmptyState icon="target" title="No solves yet today">Your first accepted solution today starts the clock. Pick one from the list above.</EmptyState>}
          </Panel>
          <Panel eyebrow="Your level" title="How we pick your problems">
            <div className="stack-sm">
              <EstimateNote p={p} />
              <p className="muted" style={{ fontSize: 13 }}>
                Warm-ups sit at or just below your comfort level. Focus problems train your least practised fundamentals.
                Stretch problems are 100–300 above it: solving them earns bonus XP and is how your level rises.
              </p>
              <div className="row wrap" style={{ marginTop: 6 }}>
                <ButtonLink href="/analytics" size="sm" icon="analytics">See analytics</ButtonLink>
                <ButtonLink href="/settings" size="sm" variant="ghost" icon="settings">Adjust daily target</ButtonLink>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </>
  )
}
