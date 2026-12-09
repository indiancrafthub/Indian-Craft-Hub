'use client'

import { useAuth } from '@payloadcms/ui'
import { BarChart3, Gauge, Link2, Search, Settings } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useState } from 'react'

const READERS = ['owner', 'admin', 'editor', 'seo_helper']

/** Sidebar group: Analytics & Tracking (reports are read-only for Editors and SEO Helpers). */
export function AnalyticsNav() {
  const role = (useAuth().user as { role?: string } | null)?.role ?? ''
  const pathname = usePathname()
  const tab = useSearchParams().get('tab') ?? 'connections'
  const [open, setOpen] = useState(true)
  if (!READERS.includes(role)) return null
  const links = [
    { href: '/admin/analytics?tab=search', tab: 'search', label: 'Search performance', Icon: Search },
    { href: '/admin/analytics?tab=traffic', tab: 'traffic', label: 'Traffic & landing pages', Icon: BarChart3 },
    { href: '/admin/analytics?tab=indexing', tab: 'indexing', label: 'Indexing & speed', Icon: Gauge },
    { href: '/admin/analytics?tab=connections', tab: 'connections', label: 'Connections', Icon: Link2 },
    ...(role === 'owner' || role === 'admin' ? [{ href: '/admin/globals/analytics-settings', tab: '', label: 'Tracking settings', Icon: Settings }] : []),
  ]
  return (
    <div className="nav-group" style={{ marginTop: 8 }}>
      <button type="button" className="nav-group__toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="nav-group__label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <BarChart3 size={14} /> Analytics &amp; Tracking
        </span>
        <span style={{ fontSize: 10, opacity: 0.6, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform .2s' }}>▼</span>
      </button>
      {open ? (
        <div className="nav-group__content">
          {links.map(({ href, label, Icon, tab: t }) => {
            const active = t ? pathname === '/admin/analytics' && (tab === t || (t === 'traffic' && tab === 'landing')) : pathname.startsWith(href)
            return (
              <Link key={href} href={href} prefetch={false} className={`nav__link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon size={15} />
                <span className="nav__link-label">{label}</span>
              </Link>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
