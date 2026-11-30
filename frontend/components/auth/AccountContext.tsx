'use client'

import { createContext, useContext } from 'react'
import type { Account } from '../../lib/types'

export const AccountContext = createContext<{ account: Account; refresh: () => Promise<void> } | null>(null)

export function useAccount() {
  const ctx = useContext(AccountContext)
  if (!ctx) throw new Error('useAccount must be used inside the app layout')
  return ctx
}
