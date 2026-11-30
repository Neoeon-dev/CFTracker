'use client'

import { useEffect, useState } from 'react'
import { useAccount } from '../components/auth/AccountContext'
import { Button, useToast } from '../components/ui'
import { invalidate } from '../hooks/useApi'
import { ApiError, post } from '../lib/api'
import { relativeTime } from '../lib/format'
import type { SyncResult } from '../lib/types'

export function useSync() {
  const toast = useToast()
  const { refresh } = useAccount()
  const [syncing, setSyncing] = useState(false)

  async function sync() {
    setSyncing(true)
    try {
      const r = await post<SyncResult>('/api/me/sync')
      toast(r.new_solved > 0 ? `${r.new_solved} new solve${r.new_solved === 1 ? '' : 's'} synced.` : r.inserted > 0 ? `${r.inserted} new submissions synced.` : 'Already up to date.', 'good')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Sync failed.', e instanceof ApiError && e.status === 429 ? 'info' : 'bad')
    } finally {
      setSyncing(false)
      await refresh()
      invalidate('/api/me/')
    }
  }
  return { sync, syncing }
}

export function SyncControl() {
  const { account } = useAccount()
  const { sync, syncing } = useSync()
  const identity = account.identity
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(t) }, [])
  if (!identity) return null
  const status = syncing || identity.sync_status === 'running' ? 'run' : identity.sync_status === 'failed' ? 'bad' : ''

  return (
    <div className="row">
      <span className="sync-meta" title={identity.sync_error ?? undefined}>
        <span className={`dot ${status ? `dot-${status}` : ''}`} />
        {syncing ? 'Syncing…' : identity.sync_status === 'failed' ? 'Last sync failed' : `Synced ${relativeTime(identity.last_synced_at)}`}
      </span>
      <Button size="sm" icon="sync" onClick={sync} loading={syncing}>Sync</Button>
    </div>
  )
}
