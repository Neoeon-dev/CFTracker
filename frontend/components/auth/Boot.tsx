import { Button } from '../ui'

export function Boot({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="center-screen">
      <div className="boot" aria-busy="true">
        <span className="brand-mark">CF</span>
        <span>{label}…</span>
      </div>
    </div>
  )
}

export function SetupRequired() {
  return (
    <div className="center-screen">
      <div className="panel panel-pad" style={{ maxWidth: 520 }}>
        <p className="eyebrow">Configuration needed</p>
        <h2 className="panel-title" style={{ marginBottom: 10 }}>Supabase is not configured</h2>
        <p className="muted">
          Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in
          <code> frontend/.env.local</code>, then restart the dev server. See the README for the full setup.
        </p>
      </div>
    </div>
  )
}

export function FatalError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="center-screen">
      <div className="panel panel-pad" style={{ maxWidth: 460, textAlign: 'center' }}>
        <p className="eyebrow">Connection problem</p>
        <h2 className="panel-title" style={{ margin: '6px 0 10px' }}>We couldn&apos;t load your account</h2>
        <p className="muted" style={{ marginBottom: 16 }}>{message}</p>
        <Button variant="primary" icon="sync" onClick={onRetry}>Try again</Button>
      </div>
    </div>
  )
}
