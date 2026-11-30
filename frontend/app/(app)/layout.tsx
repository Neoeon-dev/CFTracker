'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { AccountContext } from '../../components/auth/AccountContext'
import { useAuth } from '../../components/auth/AuthProvider'
import { Boot, FatalError, SetupRequired } from '../../components/auth/Boot'
import { Shell } from '../../components/shell/Shell'
import { useApi } from '../../hooks/useApi'
import { applyTheme } from '../../lib/theme'
import type { Account } from '../../lib/types'

/** Client-side route guard. The API enforces auth independently on every request. */
export default function AppLayout({ children }: { children: ReactNode }) {
  const { configured, ready, session } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const { data: account, error, refetch } = useApi<Account>(session ? '/api/me' : null, { maxAgeMs: 60_000 })

  useEffect(() => {
    if (ready && !session) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [ready, session, router, pathname])

  useEffect(() => {
    if (account && !account.onboarded) router.replace('/onboarding')
  }, [account, router])

  useEffect(() => {
    if (account) applyTheme(account.theme)
  }, [account?.theme]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (error?.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [error, router, pathname])

  if (!configured) return <SetupRequired />
  if (!ready || !session) return <Boot />
  if (error && !account) return <FatalError message={error.message} onRetry={() => void refetch()} />
  if (!account || !account.onboarded) return <Boot label="Loading your command center" />

  return (
    <AccountContext.Provider value={{ account, refresh: refetch }}>
      <Shell account={account}>{children}</Shell>
    </AccountContext.Provider>
  )
}
