import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="center-screen">
      <div className="empty">
        <p className="eyebrow">404</p>
        <strong style={{ fontSize: 18 }}>This page doesn&apos;t exist</strong>
        <p>The link may be outdated.</p>
        <Link className="btn btn-secondary btn-md" href="/overview">Go to overview</Link>
      </div>
    </div>
  )
}
