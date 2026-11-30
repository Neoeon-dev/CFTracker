'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { useOnline } from '../../hooks/useOnline'
import type { Account } from '../../lib/types'
import { useAuth } from '../auth/AuthProvider'
import { Icon } from '../ui/Icon'
import { NAV } from './nav'

const COLLAPSE_KEY = 'cfquest-sidebar-collapsed'

export function Avatar({ account, size = 30 }: { account: Account; size?: number }) {
  const label = account.display_name || account.identity?.handle || account.email || '?'
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {account.identity?.avatar_url && !account.identity.avatar_url.includes('no-avatar')
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={account.identity.avatar_url} alt="" referrerPolicy="no-referrer" />
        : label.slice(0, 1).toUpperCase()}
    </span>
  )
}

export function Shell({ account, children }: { account: Account; children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { signOut } = useAuth()
  const online = useOnline()
  const [collapsed, setCollapsed] = useState(false)
  const [sheet, setSheet] = useState(false)

  useEffect(() => {
    try { setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1') } catch { /* ignore */ }
  }, [])
  useEffect(() => setSheet(false), [pathname])

  function toggle() {
    setCollapsed(c => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1') } catch { /* ignore */ }
      return !c
    })
  }

  async function logout() {
    await signOut()
    router.replace('/login')
  }

  const isAdmin = account.role === 'admin'
  const sections = NAV.map(s => ({ ...s, items: s.items.filter(i => !i.admin || isAdmin) }))
  const active = (href: string) => pathname === href || pathname.startsWith(href + '/')
  const name = account.display_name || account.identity?.handle || 'Player'

  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <Link href="/overview" className="brand">
          <span className="brand-mark">CF</span>
          <span className="brand-text">CF//QUEST</span>
        </Link>
        {sections.map(section => (
          <nav className="nav" key={section.section} aria-label={section.section}>
            <div className="nav-label">{section.section}</div>
            {section.items.map(item => (
              <Link key={item.href} href={item.href} className="nav-item" aria-current={active(item.href) ? 'page' : undefined}
                title={collapsed ? item.label : undefined}>
                <Icon name={item.icon} />
                <span className="nav-text">{item.label}</span>
              </Link>
            ))}
          </nav>
        ))}
        <div className="sidebar-foot">
          <button className="nav-item collapse-btn btn-ghost" style={{ border: 0, background: 'none', cursor: 'pointer', width: '100%' }}
            onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}>
            <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} />
            <span className="nav-text">Collapse</span>
          </button>
          <button className="nav-item" style={{ border: 0, background: 'none', cursor: 'pointer', width: '100%' }} onClick={logout}
            title={collapsed ? 'Sign out' : undefined}>
            <Icon name="logout" />
            <span className="nav-text">Sign out</span>
          </button>
          <Link href="/profile" className="sidebar-user">
            <Avatar account={account} />
            <span className="sidebar-user-text">
              <strong>{name}</strong>
              <span>{account.identity ? `@${account.identity.handle}` : account.email}</span>
            </span>
          </Link>
        </div>
      </aside>

      <div>
        <div className="mobile-bar">
          <Link href="/overview" className="brand" style={{ padding: 0 }}>
            <span className="brand-mark">CF</span><span>CF//QUEST</span>
          </Link>
          <Link href="/profile" aria-label="Profile"><Avatar account={account} size={28} /></Link>
        </div>
        <main className="main" id="main">
          {!online && (
            <div className="banner banner-warn offline-banner" role="status">
              <Icon name="offline" size={16} /> You are offline. Showing the last loaded data.
            </div>
          )}
          {children}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {sections.flatMap(s => s.items).filter(i => i.mobile).map(item => (
          <Link key={item.href} href={item.href} aria-current={active(item.href) ? 'page' : undefined}>
            <Icon name={item.icon} size={20} />{item.label}
          </Link>
        ))}
        <button onClick={() => setSheet(true)} aria-haspopup="dialog"><Icon name="menu" size={20} />More</button>
      </nav>
      {sheet && (
        <div className="mobile-sheet" role="dialog" aria-modal="true" aria-label="More navigation" onClick={() => setSheet(false)}>
          <nav onClick={e => e.stopPropagation()}>
            {sections.flatMap(s => s.items).filter(i => !i.mobile).map(item => (
              <Link key={item.href} href={item.href} className="nav-item" aria-current={active(item.href) ? 'page' : undefined}>
                <Icon name={item.icon} />{item.label}
              </Link>
            ))}
            <button className="nav-item" style={{ border: 0, background: 'none', cursor: 'pointer' }} onClick={logout}>
              <Icon name="logout" />Sign out
            </button>
          </nav>
        </div>
      )}
    </div>
  )
}
