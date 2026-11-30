'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { Button, Field } from '../ui'
import { Icon } from '../ui/Icon'
import { useAuth } from './AuthProvider'
import { SetupRequired } from './Boot'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validatePassword(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Include at least one letter and one number.'
  return null
}

function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/overview'
}

export function LoginForm() {
  const { configured, session, ready } = useAuth()
  const router = useRouter()
  const params = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const next = safeNext(params.get('next'))

  useEffect(() => { if (ready && session) router.replace(next) }, [ready, session, router, next])
  if (!configured) return <SetupRequired />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email address.')
    if (!password) return setError('Enter your password.')
    setBusy(true)
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) return setError(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message)
    router.replace(next)
  }

  return (
    <div className="auth-card">
      <div>
        <h2>Welcome back</h2>
        <p className="muted" style={{ marginTop: 4 }}>Sign in to continue your run.</p>
      </div>
      <form onSubmit={submit} noValidate>
        <Field label="Email" htmlFor="email">
          <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        {error && <div className="banner banner-bad" role="alert"><Icon name="alert" size={16} />{error}</div>}
        <Button variant="primary" size="lg" type="submit" loading={busy}>Sign in</Button>
      </form>
      <div className="row-between" style={{ fontSize: 13 }}>
        <Link className="link" href="/forgot-password">Forgot password?</Link>
        <span className="muted">New here? <Link className="link" href="/signup">Create an account</Link></span>
      </div>
    </div>
  )
}

export function SignupForm() {
  const { configured } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const router = useRouter()
  if (!configured) return <SetupRequired />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email address.')
    const pwError = validatePassword(password)
    if (pwError) return setError(pwError)
    setBusy(true)
    const { data, error } = await supabase().auth.signUp({
      email: email.trim(), password, options: { emailRedirectTo: `${window.location.origin}/onboarding` },
    })
    setBusy(false)
    if (error) return setError(error.message)
    if (data.session) router.replace('/onboarding')
    else setSent(true)
  }

  if (sent) {
    return (
      <div className="auth-card">
        <div className="empty-icon"><Icon name="check" /></div>
        <h2>Check your inbox</h2>
        <p className="muted">We sent a confirmation link to <strong>{email}</strong>. Open it to activate your account and set up your profile.</p>
        <Link className="link" href="/login">Back to sign in</Link>
      </div>
    )
  }

  return (
    <div className="auth-card">
      <div>
        <h2>Create your account</h2>
        <p className="muted" style={{ marginTop: 4 }}>Free. Link your Codeforces handle in the next step.</p>
      </div>
      <form onSubmit={submit} noValidate>
        <Field label="Email" htmlFor="email">
          <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters, with a letter and a number.">
          <input id="password" className="input" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        {error && <div className="banner banner-bad" role="alert"><Icon name="alert" size={16} />{error}</div>}
        <Button variant="primary" size="lg" type="submit" loading={busy}>Create account</Button>
      </form>
      <p className="auth-foot">Already have an account? <Link href="/login">Sign in</Link></p>
    </div>
  )
}

export function ForgotForm() {
  const { configured } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  if (!configured) return <SetupRequired />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email address.')
    setBusy(true)
    const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
    setBusy(false)
    if (error) return setError(error.message)
    setSent(true)
  }

  return (
    <div className="auth-card">
      <div>
        <h2>Reset your password</h2>
        <p className="muted" style={{ marginTop: 4 }}>We&apos;ll email you a link to choose a new one.</p>
      </div>
      {sent ? (
        <div className="banner banner-accent"><Icon name="check" size={16} />If an account exists for {email}, a reset link is on its way.</div>
      ) : (
        <form onSubmit={submit} noValidate>
          <Field label="Email" htmlFor="email">
            <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
          </Field>
          {error && <div className="banner banner-bad" role="alert"><Icon name="alert" size={16} />{error}</div>}
          <Button variant="primary" size="lg" type="submit" loading={busy}>Send reset link</Button>
        </form>
      )}
      <p className="auth-foot"><Link href="/login">Back to sign in</Link></p>
    </div>
  )
}

export function ResetForm() {
  const { configured, ready, session } = useAuth()
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!configured) return <SetupRequired />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const pwError = validatePassword(password)
    if (pwError) return setError(pwError)
    if (password !== confirm) return setError('Passwords do not match.')
    setBusy(true)
    const { error } = await supabase().auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(error.message)
    router.replace('/overview')
  }

  if (ready && !session) {
    return (
      <div className="auth-card">
        <h2>Link expired</h2>
        <p className="muted">This reset link is invalid or has expired. Request a new one.</p>
        <Link className="link" href="/forgot-password">Request a new link</Link>
      </div>
    )
  }

  return (
    <div className="auth-card">
      <div>
        <h2>Choose a new password</h2>
        <p className="muted" style={{ marginTop: 4 }}>You&apos;ll stay signed in after updating it.</p>
      </div>
      <form onSubmit={submit} noValidate>
        <Field label="New password" htmlFor="pw" hint="At least 8 characters, with a letter and a number.">
          <input id="pw" className="input" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" htmlFor="pw2">
          <input id="pw2" className="input" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
        </Field>
        {error && <div className="banner banner-bad" role="alert"><Icon name="alert" size={16} />{error}</div>}
        <Button variant="primary" size="lg" type="submit" loading={busy || !ready}>Update password</Button>
      </form>
    </div>
  )
}
