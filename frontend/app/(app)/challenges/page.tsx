'use client'

import { Badge, EmptyState, ErrorState, Panel, PageHeader, SkeletonPanel } from '../../../components/ui'
import { ChallengeCard, QuestItem } from '../../../features/cards'
import { useApi } from '../../../hooks/useApi'
import { shortDate } from '../../../lib/format'
import type { Dashboard } from '../../../lib/types'

function weekRange(today: string) {
  const d = new Date(today + 'T00:00:00Z')
  const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000)
  const sunday = new Date(monday.getTime() + 6 * 86400000)
  const iso = (x: Date) => x.toISOString().slice(0, 10)
  return `${shortDate(iso(monday))} – ${shortDate(iso(sunday))}`
}

export default function ChallengesPage() {
  const { data, error, loading, refetch } = useApi<Dashboard>('/api/me/dashboard')
  return (
    <>
      <PageHeader title="Challenges" subtitle="Daily quests adapt to your level. Weekly goals reward consistency. Live events come from the community." />
      {loading ? <div className="grid grid-2"><SkeletonPanel /><SkeletonPanel /></div>
        : error && !data ? <Panel><ErrorState error={error} onRetry={refetch} /></Panel>
        : data && (
          <div className="stack">
            <div className="grid grid-2">
              <Panel eyebrow="Resets at midnight" title="Daily quests"
                action={<Badge tone="accent">{data.daily_quests.filter(q => q.completed).length}/{data.daily_quests.length}</Badge>}>
                <div className="quest-list">{data.daily_quests.map(q => <QuestItem key={q.id} quest={q} />)}</div>
                <p className="faint" style={{ fontSize: 12, marginTop: 12 }}>
                  The stretch threshold follows your comfort level ({data.progression.comfort_rating}), so it rises as you improve.
                </p>
              </Panel>
              <Panel eyebrow={weekRange(data.today)} title="Weekly goals"
                action={<Badge tone="accent">{data.weekly_quests.filter(q => q.completed).length}/{data.weekly_quests.length}</Badge>}>
                <div className="quest-list">{data.weekly_quests.map(q => <QuestItem key={q.id} quest={q} />)}</div>
                <p className="faint" style={{ fontSize: 12, marginTop: 12 }}>Weekly volume scales with your daily target. Missed a day? Your streak shields have you covered.</p>
              </Panel>
            </div>
            <div>
              <h2 className="panel-title" style={{ marginBottom: 12 }}>Live events</h2>
              {data.challenges.length
                ? <div className="grid grid-3">{data.challenges.map(c => <ChallengeCard key={c.id} c={c} />)}</div>
                : <Panel><EmptyState icon="challenges" title="No live events right now">Community challenges published by admins appear here, with their own XP rewards.</EmptyState></Panel>}
            </div>
          </div>
        )}
    </>
  )
}
