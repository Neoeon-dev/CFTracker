'use client'

import Link from 'next/link'
import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { clampPct } from '../../lib/format'
import { Icon } from './Icon'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

export function Button({ variant = 'secondary', size = 'md', loading, icon, children, className = '', ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: string }) {
  return (
    <button className={`btn btn-${variant} btn-${size} ${className}`} disabled={loading || rest.disabled} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} size={size === 'sm' ? 14 : 16} /> : null}
      {children}
    </button>
  )
}

export function ButtonLink({ href, variant = 'secondary', size = 'md', icon, children, external }:
  { href: string; variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: string; children: ReactNode; external?: boolean }) {
  const cls = `btn btn-${variant} btn-${size}`
  if (external) {
    return <a className={cls} href={href} target="_blank" rel="noreferrer">{children}{icon && <Icon name={icon} size={14} />}</a>
  }
  return <Link className={cls} href={href}>{icon && <Icon name={icon} size={16} />}{children}</Link>
}

export function Panel({ title, eyebrow, action, children, className = '', pad = true }:
  { title?: ReactNode; eyebrow?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`panel ${pad ? 'panel-pad' : ''} ${className}`}>
      {(title || action || eyebrow) && (
        <header className="panel-head">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            {title && <h2 className="panel-title">{title}</h2>}
          </div>
          {action && <div className="panel-action">{action}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {action && <div className="page-action">{action}</div>}
    </header>
  )
}

export function Meter({ value, max, tone = 'accent', size = 'md', label, color }:
  { value: number; max: number; tone?: 'accent' | 'good' | 'muted'; size?: 'sm' | 'md' | 'lg'; label?: string; color?: string }) {
  const p = clampPct(value, max)
  return (
    <div className={`meter meter-${size} meter-${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={max}
      aria-valuenow={Math.min(value, max)} aria-label={label}>
      <span style={{ width: `${p}%`, ...(color ? { background: color } : {}) }} />
    </div>
  )
}

export function Ring({ value, max, size = 88, stroke = 7, children, label }:
  { value: number; max: number; size?: number; stroke?: number; children?: ReactNode; label?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const p = clampPct(value, max) / 100
  return (
    <div className="ring" style={{ width: size, height: size }} role="progressbar" aria-valuemin={0} aria-valuemax={max}
      aria-valuenow={Math.min(value, max)} aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-fill" strokeWidth={stroke} fill="none"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  )
}

export function Badge({ children, tone = 'neutral', icon, title }:
  { children: ReactNode; tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad' | 'estimate'; icon?: string; title?: string }) {
  return <span className={`badge badge-${tone}`} title={title}>{icon && <Icon name={icon} size={12} />}{children}</span>
}

export function Skeleton({ h = 16, w = '100%', r = 6 }: { h?: number | string; w?: number | string; r?: number }) {
  return <span className="skeleton" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />
}

export function SkeletonPanel({ lines = 3, h = 180 }: { lines?: number; h?: number }) {
  return (
    <div className="panel panel-pad" style={{ minHeight: h }} aria-busy="true" aria-label="Loading">
      <Skeleton h={12} w={90} />
      <div style={{ height: 12 }} />
      <Skeleton h={20} w="45%" />
      <div className="stack-sm" style={{ marginTop: 20 }}>
        {Array.from({ length: lines }, (_, i) => <Skeleton key={i} h={12} w={`${90 - i * 15}%`} />)}
      </div>
    </div>
  )
}

export function EmptyState({ icon = 'sparkle', title, children, action }:
  { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={20} /></div>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: { message: string; status?: number }; onRetry?: () => void }) {
  const offline = error.status === 0
  return (
    <div className="empty error-state" role="alert">
      <div className="empty-icon"><Icon name={offline ? 'offline' : 'alert'} size={20} /></div>
      <strong>{offline ? 'Connection problem' : 'Could not load this'}</strong>
      <p>{error.message}</p>
      {onRetry && <Button size="sm" onClick={onRetry} icon="sync">Try again</Button>}
    </div>
  )
}

export function Stat({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <strong className="stat-value" style={accent ? { color: accent } : undefined}>{value}</strong>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  )
}

export function Field({ label, hint, error, children, htmlFor }:
  { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  )
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
type Toast = { id: number; message: string; tone: 'info' | 'good' | 'bad' }
const ToastContext = createContext<(message: string, tone?: Toast['tone']) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts(t => [...t.slice(-2), { id, message, tone }])
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => <ToastItem key={t.id} toast={t} onDone={() => setToasts(all => all.filter(x => x.id !== t.id))} />)}
      </div>
    </ToastContext.Provider>
  )
}

function ToastItem({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4500)
    return () => clearTimeout(t)
  }, [onDone])
  return (
    <div className={`toast toast-${toast.tone}`}>
      <Icon name={toast.tone === 'good' ? 'check' : toast.tone === 'bad' ? 'alert' : 'info'} size={16} />
      <span>{toast.message}</span>
      <button onClick={onDone} aria-label="Dismiss"><Icon name="x" size={14} /></button>
    </div>
  )
}

export const useToast = () => useContext(ToastContext)
