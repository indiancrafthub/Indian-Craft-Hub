'use client'

import { useAuth } from '@payloadcms/ui'
import { BarChart3, Gauge, Link2, Search, Settings } from 'lucide-react'
import { usePathname, useSearchParams } from 'next/navigation'
import { NavSection } from '../NavClient'

const READERS = ['owner', 'admin', 'editor', 'seo_helper']

/** Sidebar group: Analytics & Tracking (reports are read-only for Editors and SEO Helpers). */
export function AnalyticsNav() {
  const role = (useAuth().user as { role?: string } | null)?.role ?? ''
  const pathname = usePathname()
  const tab = useSearchParams().get('tab') ?? 'connections'
  if (!READERS.includes(role)) return null
  const links = [
    { href: '/admin/analytics?tab=search', tab: 'search', label: 'Search performance', Icon: Search },
    { href: '/admin/analytics?tab=traffic', tab: 'traffic', label: 'Traffic & landing pages', Icon: BarChart3 },
    { href: '/admin/analytics?tab=indexing', tab: 'indexing', label: 'Indexing & speed', Icon: Gauge },
    { href: '/admin/analytics?tab=connections', tab: 'connections', label: 'Connections', Icon: Link2 },
    ...(role === 'owner' || role === 'admin' ? [{ href: '/admin/globals/analytics-settings', tab: '', label: 'Tracking settings', Icon: Settings }] : []),
  ]
  return (
    <NavSection
      label="Analytics & Tracking"
      items={links.map(({ href, label, Icon, tab: t }) => ({
        href,
        label,
        Icon,
        active: t ? pathname === '/admin/analytics' && (tab === t || (t === 'traffic' && tab === 'landing')) : pathname.startsWith(href),
      }))}
    />
  )
}
