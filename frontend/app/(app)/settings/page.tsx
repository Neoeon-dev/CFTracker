'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { useAccount } from '../../../components/auth/AccountContext'
import { useAuth } from '../../../components/auth/AuthProvider'
import { validatePassword } from '../../../components/auth/forms'
import { Button, Field, Panel, PageHeader, useToast } from '../../../components/ui'
import { invalidate } from '../../../hooks/useApi'
import { ApiError, patch } from '../../../lib/api'
import { supabase } from '../../../lib/supabase'
import { applyTheme } from '../../../lib/theme'
import { allTimezones } from '../../../lib/timezones'
import type { Account, Theme } from '../../../lib/types'

export default function SettingsPage() {
  const { account, refresh } = useAccount()
  const { signOut } = useAuth()
  const router = useRouter()
  const toast = useToast()
  const [name, setName] = useState(account.display_name ?? '')
  const [tz, setTz] = useState(account.timezone)
  const [goal, setGoal] = useState(account.daily_goal)
  const [target, setTarget] = useState(String(account.target_rating ?? ''))
  const [theme, setTheme] = useState<Theme>(account.theme)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = name !== (account.display_name ?? '') || tz !== account.timezone || goal !== account.daily_goal
    || target !== String(account.target_rating ?? '') || theme !== account.theme

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const t = Number(target)
    if (target && (!Number.isInteger(t) || t < 800 || t > 4000)) return setError('Target rating must be between 800 and 4000.')
    setSaving(true)
    try {
      await patch<Account>('/api/me', {
        display_name: name, timezone: tz, daily_goal: goal, theme,
        ...(target ? { target_rating: t } : { clear_target_rating: true }),
      })
      await refresh()
      invalidate('/api/me/')
      toast('Settings saved.', 'good')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save settings.')
    } finally {
      setSaving(false)
    }
  }

  function pickTheme(t: Theme) {
    setTheme(t)
    applyTheme(t) // preview immediately; persisted on save
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid grid-2">
        <Panel eyebrow="Preferences" title="Practice & display">
          <form className="stack" onSubmit={save} noValidate>
            <Field label="Display name" htmlFor="name" hint="Shown in the app instead of your handle.">
              <input id="name" className="input" value={name} maxLength={60} onChange={e => setName(e.target.value)} />
            </Field>
            <Field label="Daily target" hint="Problems per day. Weekly volume goal is 4× this.">
              <div className="segmented" role="group" aria-label="Daily target">
                {[1, 2, 3, 4, 5, 7, 10].map(n => <button type="button" key={n} aria-pressed={goal === n} onClick={() => setGoal(n)}>{n}</button>)}
              </div>
            </Field>
            <Field label="Target rating" htmlFor="target" hint="Leave empty to clear.">
              <input id="target" className="input" inputMode="numeric" value={target} onChange={e => setTarget(e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="Timezone" htmlFor="tz" hint="Your day, streak and quests roll over at midnight here.">
              <select id="tz" className="select" value={tz} onChange={e => setTz(e.target.value)}>
                {allTimezones().map(z => <option key={z} value={z}>{z}</option>)}
              </select>
            </Field>
            <Field label="Theme">
              <div className="segmented" role="group" aria-label="Theme">
                {(['dark', 'light', 'system'] as const).map(t => <button type="button" key={t} aria-pressed={theme === t} onClick={() => pickTheme(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
              </div>
            </Field>
            {error && <div className="banner banner-bad" role="alert">{error}</div>}
            <div><Button variant="primary" type="submit" loading={saving} disabled={!dirty}>Save changes</Button></div>
          </form>
        </Panel>
        <div className="stack">
          <PasswordPanel />
          <Panel eyebrow="Account" title="Session">
            <div className="stack-sm" style={{ fontSize: 13 }}>
              <div className="row-between"><span className="muted">Email</span><span>{account.email}</span></div>
              <div className="row-between"><span className="muted">Role</span><span>{account.role === 'admin' ? 'Administrator' : 'Member'}</span></div>
              <div style={{ marginTop: 8 }}>
                <Button icon="logout" onClick={async () => { await signOut(); router.replace('/login') }}>Sign out</Button>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </>
  )
}

function PasswordPanel() {
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const v = validatePassword(pw)
    if (v) return setError(v)
    if (pw !== pw2) return setError('Passwords do not match.')
    setBusy(true)
    setError(null)
    const { error } = await supabase().auth.updateUser({ password: pw })
    setBusy(false)
    if (error) return setError(error.message)
    setPw('')
    setPw2('')
    toast('Password updated.', 'good')
  }

  return (
    <Panel eyebrow="Security" title="Change password">
      <form className="stack-sm" onSubmit={submit} noValidate>
        <Field label="New password" htmlFor="npw"><input id="npw" className="input" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></Field>
        <Field label="Confirm" htmlFor="npw2" error={error}><input id="npw2" className="input" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></Field>
        <div><Button type="submit" loading={busy} disabled={!pw}>Update password</Button></div>
      </form>
    </Panel>
  )
}
