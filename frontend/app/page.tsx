'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { useAuth } from '../components/auth/AuthProvider'
import { AuthLayout } from '../components/auth/AuthLayout'
import { Boot } from '../components/auth/Boot'

export default function Home() {
  const { ready, session, configured } = useAuth()
  const router = useRouter()
  useEffect(() => { if (ready && session) router.replace('/overview') }, [ready, session, router])
  if (configured && (!ready || session)) return <Boot />

  return (
    <AuthLayout>
      <div className="auth-card">
        <div>
          <p className="eyebrow">CF//QUEST</p>
          <h2 style={{ marginTop: 6 }}>Practise with purpose.</h2>
          <p className="muted" style={{ marginTop: 6 }}>
            Link your Codeforces handle and get a daily mission, problems picked for your level and weak topics, and a clear path to your next rank.
          </p>
        </div>
        <Link className="btn btn-primary btn-lg" href="/signup">Create a free account</Link>
        <Link className="btn btn-secondary btn-lg" href="/login">Sign in</Link>
      </div>
    </AuthLayout>
  )
}
