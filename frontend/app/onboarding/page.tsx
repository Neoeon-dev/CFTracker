'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../components/auth/AuthProvider'
import { Boot, FatalError, SetupRequired } from '../../components/auth/Boot'
import { Button, Field, useToast } from '../../components/ui'
import { Icon } from '../../components/ui/Icon'
import { invalidate, useApi } from '../../hooks/useApi'
import { ApiError, get, patch, post, put } from '../../lib/api'
import { rankColor, rankFor } from '../../lib/ranks'
import { allTimezones, browserTimezone } from '../../lib/timezones'
import type { Account, SyncResult } from '../../lib/types'

export default function Onboarding() {
  const { configured, ready, session } = useAuth()
  const router = useRouter()
  const { data: account, error, refetch } = useApi<Account>(session ? '/api/me' : null)
  const [step, setStep] = useState(0)

  useEffect(() => { if (ready && !session) router.replace('/login?next=/onboarding') }, [ready, session, router])
  useEffect(() => { if (account?.onboarded) router.replace('/overview') }, [account, router])
  useEffect(() => { if (account?.identity && step === 0) setStep(1) }, [account]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!configured) return <SetupRequired />
  if (error && !account) return <FatalError message={error.message} onRetry={() => void refetch()} />
  if (!ready || !session || !account) return <Boot />

  return (
    <div className="onboard">
      <div className="brand" style={{ padding: 0 }}><span className="brand-mark">CF</span>CF//QUEST</div>
      <div className="steps" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map(i => <span key={i} data-on={i <= step} />)}</div>
      {step === 0 && <HandleStep onDone={async () => { await refetch(); setStep(1) }} />}
      {step === 1 && <GoalsStep account={account} onBack={() => setStep(0)} onDone={() => setStep(2)} />}
      {step === 2 && <SyncStep account={account} onDone={() => { invalidate('/api/me'); router.replace('/overview') }} />}
    </div>
  )
}

function HandleStep({ onDone }: { onDone: () => Promise<void> }) {
  const [handle, setHandle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const h = handle.trim().replace(/^@/, '')
    if (!/^[A-Za-z0-9_.-]{3,24}$/.test(h)) return setError('Handles are 3–24 letters, digits, _ . or -')
    setBusy(true)
    setError(null)
    try {
      await put<Account>('/api/me/handle', { handle: h })
      await onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not link this handle.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div>
        <h1>Link your Codeforces handle</h1>
        <p className="muted" style={{ marginTop: 6 }}>We read your public submissions and contest history. You can prove you own the handle later from your profile.</p>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        <Field label="Codeforces handle" htmlFor="handle" error={error}>
          <div className="input-group">
            <span className="input-prefix">@</span>
            <input id="handle" className="input" value={handle} onChange={e => setHandle(e.target.value)} autoFocus
              autoComplete="off" spellCheck={false} placeholder="your_handle" aria-invalid={!!error} />
          </div>
        </Field>
        <Button variant="primary" size="lg" type="submit" loading={busy}>Continue</Button>
      </form>
    </>
  )
}

function GoalsStep({ account, onBack, onDone }: { account: Account; onBack: () => void; onDone: () => void }) {
  const current = account.identity?.rating ?? null
  const suggested = Math.min(4000, Math.max(1200, (rankFor(current).min || 1000) + (current ? 300 : 200)))
  const [target, setTarget] = useState(String(account.target_rating ?? suggested))
  const [goal, setGoal] = useState(account.daily_goal)
  const [tz, setTz] = useState(account.timezone === 'UTC' ? browserTimezone() : account.timezone)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const t = Number(target)
    if (target && (!Number.isInteger(t) || t < 800 || t > 4000)) return setError('Target rating must be between 800 and 4000.')
    setBusy(true)
    try {
      await patch('/api/me', { timezone: tz, daily_goal: goal, ...(target ? { target_rating: t } : { clear_target_rating: true }) })
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div>
        <h1>Set your goals</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          @{account.identity?.handle}{current != null && <> is currently <strong style={{ color: rankColor(current) }}>{rankFor(current).name} · {current}</strong></>}.
          Quests and recommendations adapt to these.
        </p>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        <Field label="Target rating" htmlFor="target" hint="Where you want to be. You can change this any time.">
          <input id="target" className="input" inputMode="numeric" value={target} onChange={e => setTarget(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Daily target" hint="Problems per day. Sustainable beats heroic: 2–4 is a good start.">
          <div className="segmented" role="group" aria-label="Daily target">
            {[1, 2, 3, 4, 5, 7].map(n => <button type="button" key={n} aria-pressed={goal === n} onClick={() => setGoal(n)}>{n}</button>)}
          </div>
        </Field>
        <Field label="Timezone" htmlFor="tz" hint="Days, streaks and quests reset at midnight here.">
          <select id="tz" className="select" value={tz} onChange={e => setTz(e.target.value)}>
            {allTimezones().map(z => <option key={z} value={z}>{z}</option>)}
          </select>
        </Field>
        {error && <div className="banner banner-bad" role="alert"><Icon name="alert" size={16} />{error}</div>}
        <div className="row">
          <Button type="button" variant="ghost" onClick={onBack}>Back</Button>
          <Button variant="primary" size="lg" type="submit" loading={busy} className="grow" style={{ flex: 1 }}>Continue</Button>
        </div>
      </form>
    </>
  )
}

function SyncStep({ account, onDone }: { account: Account; onDone: () => void }) {
  const toast = useToast()
  const [state, setState] = useState<'idle' | 'syncing' | 'done' | 'error'>(account.identity?.last_synced_at ? 'done' : 'idle')
  const [result, setResult] = useState<SyncResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [finishing, setFinishing] = useState(false)

  async function sync() {
    setState('syncing')
    setError(null)
    try {
      setResult(await post<SyncResult>('/api/me/sync'))
      setState('done')
    } catch (err) {
      if (err instanceof ApiError && err.code === 'sync_in_progress') {
        // Another tab/request is importing: wait for it rather than claiming success early.
        for (let i = 0; i < 90; i++) {
          await new Promise(r => setTimeout(r, 2000))
          const me = await get<Account>('/api/me').catch(() => null)
          if (me?.identity && me.identity.sync_status !== 'running') {
            if (me.identity.sync_status === 'failed') break
            setState('done')
            return
          }
        }
      }
      if (err instanceof ApiError && err.status === 429) { setState('done'); return }
      setError(err instanceof ApiError ? err.message : 'Sync failed.')
      setState('error')
    }
  }

  async function finish() {
    setFinishing(true)
    try {
      await patch('/api/me', { complete_onboarding: true })
      onDone()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not finish setup.', 'bad')
      setFinishing(false)
    }
  }

  const started = useRef(false)
  useEffect(() => {
    // Guard against double-invocation (React Strict Mode runs effects twice in development).
    if (started.current || state !== 'idle') return
    started.current = true
    void sync()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div>
        <h1>Importing your history</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          We fetch every submission and rated contest for @{account.identity?.handle}. Large histories take a few seconds:
          Codeforces allows one request every two seconds.
        </p>
      </div>
      <div className="panel panel-pad stack-sm">
        {state === 'syncing' && <div className="row"><span className="spinner" /> Syncing with Codeforces…</div>}
        {state === 'done' && (
          <div className="row"><Icon name="check" style={{ color: 'var(--good)' }} />
            {result ? `Imported ${result.inserted.toLocaleString()} submissions and ${result.contests} contests.` : 'Your history is synced.'}
          </div>
        )}
        {state === 'error' && (
          <div className="stack-sm">
            <div className="banner banner-bad" role="alert"><Icon name="alert" size={16} />{error}</div>
            <Button size="sm" icon="sync" onClick={sync}>Retry sync</Button>
          </div>
        )}
      </div>
      <Button variant="primary" size="lg" onClick={finish} loading={finishing} disabled={state === 'syncing'}>
        {state === 'error' ? 'Skip for now' : 'Open my command center'}
      </Button>
    </>
  )
}
