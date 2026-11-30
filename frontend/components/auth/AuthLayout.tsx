import Link from 'next/link'
import type { ReactNode } from 'react'
import { Icon } from '../ui/Icon'

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <aside className="auth-side">
        <Link href="/" className="brand"><span className="brand-mark">CF</span>CF//QUEST</Link>
        <div className="auth-pitch">
          <h1>Your competitive programming <span>command center.</span></h1>
          <p>Know what to practise today, see exactly how you&apos;re improving, and turn every accepted solution into progress.</p>
          <div className="auth-points">
            <div><Icon name="target" /> Adaptive daily missions tuned to your level</div>
            <div><Icon name="analytics" /> Rating, topic mastery and consistency analytics</div>
            <div><Icon name="roadmap" /> A clear road from Newbie to Grandmaster</div>
          </div>
        </div>
        <p className="faint" style={{ fontSize: 12 }}>Built on public Codeforces data. Not affiliated with Codeforces.</p>
      </aside>
      <main className="auth-main">{children}</main>
    </div>
  )
}
