'use client'

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="center-screen">
      <div className="panel panel-pad" style={{ maxWidth: 440, textAlign: 'center' }}>
        <p className="eyebrow">Unexpected error</p>
        <h2 className="panel-title" style={{ margin: '6px 0 10px' }}>Something went wrong</h2>
        <p className="muted" style={{ marginBottom: 16 }}>The page hit an error it couldn&apos;t recover from.{error.digest ? ` (ref ${error.digest})` : ''}</p>
        <button className="btn btn-primary btn-md" onClick={() => reset()}>Try again</button>
      </div>
    </div>
  )
}
