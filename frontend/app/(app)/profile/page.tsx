'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { useAccount } from '../../../components/auth/AccountContext'
import { Badge, Button, ButtonLink, Field, Panel, PageHeader, Stat, useToast } from '../../../components/ui'
import { Icon } from '../../../components/ui/Icon'
import { Avatar } from '../../../components/shell/Shell'
import { SyncControl } from '../../../features/sync'
import { invalidate, useApi } from '../../../hooks/useApi'
import { ApiError, del, post, put } from '../../../lib/api'
import { fmt, relativeTime } from '../../../lib/format'
import { rankColor, rankFor } from '../../../lib/ranks'
import type { Account, Dashboard, Verification } from '../../../lib/types'

export default function ProfilePage() {
  const { account } = useAccount()
  const id = account.identity
  const dash = useApi<Dashboard>('/api/me/dashboard')
  const p = dash.data?.progression

  return (
    <>
      <PageHeader title="Profile" action={<SyncControl />} />
      <div className="stack">
        <section className="panel panel-pad row wrap" style={{ gap: 20 }}>
          <Avatar account={account} size={64} />
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2 style={{ fontSize: 20, fontWeight: 650 }}>{account.display_name || id?.handle || 'Player'}</h2>
            <div className="row wrap" style={{ marginTop: 6 }}>
              {id && <a className="link" href={`https://codeforces.com/profile/${id.handle}`} target="_blank" rel="noreferrer">@{id.handle}</a>}
              {id && (id.verified ? <Badge tone="good" icon="check">Verified owner</Badge> : <Badge tone="warn" icon="alert" title="Anyone can link a public handle. Verify to prove it is yours.">Unverified</Badge>)}
              {account.role === 'admin' && <Badge tone="accent" icon="admin">Admin</Badge>}
            </div>
          </div>
          {id?.rating != null && <Stat label="Rating" value={id.rating} accent={rankColor(id.rating)} sub={rankFor(id.rating).name} />}
          {p && <Stat label="Level" value={p.level} sub={p.level_title} />}
          {p && <Stat label="Solved" value={fmt(p.total_solved)} sub="unique problems" />}
        </section>
        <div className="grid grid-2">
          <HandlePanel account={account} />
          <VerifyPanel account={account} />
        </div>
      </div>
    </>
  )
}

function HandlePanel({ account }: { account: Account }) {
  const { refresh } = useAccount()
  const toast = useToast()
  const router = useRouter()
  const id = account.identity
  const [editing, setEditing] = useState(false)
  const [handle, setHandle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function change(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await put<Account>('/api/me/handle', { handle: handle.trim().replace(/^@/, '') })
      await refresh()
      invalidate('/api/me/')
      setEditing(false)
      toast('Handle linked. Sync to import its history.', 'good')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not link handle.')
    } finally {
      setBusy(false)
    }
  }

  async function unlink() {
    if (!confirm('Unlink this Codeforces handle? Your account settings stay; you can link again later.')) return
    try {
      await del<Account>('/api/me/handle')
      await refresh()
      router.replace('/onboarding')
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not unlink.', 'bad')
    }
  }

  return (
    <Panel eyebrow="Codeforces identity" title="Linked handle">
      {id && !editing ? (
        <div className="stack-sm" style={{ fontSize: 13 }}>
          <div className="row-between"><span className="muted">Handle</span><span className="mono">{id.handle}</span></div>
          <div className="row-between"><span className="muted">Rating / peak</span><span className="mono"><span style={{ color: rankColor(id.rating) }}>{id.rating ?? '—'}</span> / <span style={{ color: rankColor(id.max_rating) }}>{id.max_rating ?? '—'}</span></span></div>
          <div className="row-between"><span className="muted">Last synced</span><span>{relativeTime(id.last_synced_at)}</span></div>
          <div className="row-between"><span className="muted">History</span><span>{id.history_complete ? 'Complete' : 'Partial: next sync backfills it'}</span></div>
          <div className="row" style={{ marginTop: 8 }}>
            <Button size="sm" onClick={() => { setEditing(true); setHandle(id.handle) }}>Change handle</Button>
            <Button size="sm" variant="ghost" onClick={unlink}>Unlink</Button>
          </div>
        </div>
      ) : (
        <form className="stack-sm" onSubmit={change}>
          <Field label="Codeforces handle" error={error}>
            <div className="input-group"><span className="input-prefix">@</span>
              <input className="input" value={handle} onChange={e => setHandle(e.target.value)} spellCheck={false} aria-label="Codeforces handle" /></div>
          </Field>
          <p className="faint" style={{ fontSize: 12 }}>Changing handles resets verification. Your XP is recalculated from the new handle&apos;s history.</p>
          <div className="row">
            <Button variant="primary" size="sm" type="submit" loading={busy}>Link handle</Button>
            {id && <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>Cancel</Button>}
          </div>
        </form>
      )}
    </Panel>
  )
}

function VerifyPanel({ account }: { account: Account }) {
  const { refresh } = useAccount()
  const toast = useToast()
  const { data: v, refetch } = useApi<Verification>(account.identity ? '/api/me/handle/verification' : null, { maxAgeMs: 0 })
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<Verification | null>(null)
  const cur = state ?? v
  const [, tick] = useState(0)
  useEffect(() => {
    if (cur?.status !== 'pending') return
    const t = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(t)
  }, [cur?.status])

  if (!account.identity) return null
  if (account.identity.verified) {
    return (
      <Panel eyebrow="Ownership" title="Verified">
        <p className="muted" style={{ fontSize: 13 }}>
          You proved ownership of @{account.identity.handle}{account.identity.verified_at ? ` ${relativeTime(account.identity.verified_at)}` : ''}.
          No other account can claim it.
        </p>
      </Panel>
    )
  }

  async function run(path: string) {
    setBusy(true)
    try {
      const r = await post<Verification>(path)
      setState(r)
      if (r.status === 'verified') {
        toast('Handle verified.', 'good')
        await refresh()
      } else if (path.endsWith('check')) {
        toast(r.message, 'info')
      }
      void refetch()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Verification failed.', 'bad')
    } finally {
      setBusy(false)
    }
  }

  const remaining = cur?.expires_at ? Math.max(0, Math.floor((new Date(cur.expires_at).getTime() - Date.now()) / 1000)) : 0

  return (
    <Panel eyebrow="Ownership" title="Verify your handle" action={<Badge tone="warn">Unverified</Badge>}>
      <div className="stack-sm" style={{ fontSize: 13 }}>
        <p className="muted">
          Codeforces handles are public, so linking one doesn&apos;t prove it&apos;s yours. Verify by submitting code that
          <strong> fails to compile</strong> to a problem we choose, within 15 minutes.
        </p>
        {cur?.status === 'pending' && cur.problem_url ? (
          <>
            <div className="banner banner-accent">
              <Icon name="info" size={16} />
              <span className="grow">Submit a compilation error to <strong>{cur.contest_id}{cur.problem_index}</strong>. {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} left.</span>
            </div>
            <div className="row wrap">
              <ButtonLink href={cur.problem_url} external icon="external" size="sm">Open {cur.contest_id}{cur.problem_index}</ButtonLink>
              <Button variant="primary" size="sm" onClick={() => run('/api/me/handle/verification/check')} loading={busy}>I&apos;ve submitted, check</Button>
            </div>
          </>
        ) : (
          <>
            {cur?.status === 'expired' && <div className="banner banner-warn"><Icon name="clock" size={16} />The last attempt expired.</div>}
            <div><Button variant="primary" size="sm" onClick={() => run('/api/me/handle/verification')} loading={busy} icon="shield">Start verification</Button></div>
          </>
        )}
      </div>
    </Panel>
  )
}
