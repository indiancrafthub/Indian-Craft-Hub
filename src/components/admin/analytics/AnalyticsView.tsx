import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'

import { EVENT_MAP } from '@/analytics/events'
import { SERVER_URL } from '@/lib/env'

import { AnalyticsClient } from './AnalyticsClient'

const READERS = ['owner', 'admin', 'editor', 'seo_helper']

/** Public routes served by code rather than a CMS page; offered when no published page has that path. */
const FIXED_ROUTES = [{ title: 'Contact (form)', path: '/contact' }]
const withFixedRoutes = (list: { title: string; path: string }[]) => [...list, ...FIXED_ROUTES.filter((f) => !list.some((t) => t.path === f.path))]

/** Analytics & Tracking: connections, Search Console, GA4, landing pages, indexing & speed, UTM builder, event map. */
export async function AnalyticsView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, permissions, visibleEntities, locale } = initPageResult
  const role = (req.user as { role?: string } | null)?.role ?? ''
  const sp = (searchParams ?? {}) as Record<string, string | undefined>
  const pages = READERS.includes(role)
    ? (await req.payload.find({ collection: 'pages', where: { _status: { equals: 'published' } }, depth: 0, limit: 200, overrideAccess: true, select: { title: true, path: true } })).docs.map((p) => ({ title: p.title, path: p.path ?? '/' }))
    : []
  const posts = READERS.includes(role)
    ? (await req.payload.find({ collection: 'posts', where: { _status: { equals: 'published' } }, depth: 0, limit: 300, overrideAccess: true, select: { title: true, slug: true } })).docs.map((p) => ({ title: p.title, path: `/blog/${p.slug}` }))
    : []
  return (
    <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} searchParams={searchParams} user={req.user ?? undefined} visibleEntities={visibleEntities}>
      <Gutter>
        <h1 style={{ margin: '24px 0 4px' }}>Analytics &amp; tracking</h1>
        <p style={{ margin: '0 0 20px', opacity: 0.7 }}>Search Console, Google Analytics and site speed in one place. Every number shows its source, date range and freshness; nothing is estimated.</p>
        {READERS.includes(role) ? (
          <AnalyticsClient initialTab={sp.tab ?? 'connections'} flash={{ connected: sp.connected === '1', error: sp.error ?? null }} origin={SERVER_URL} targets={withFixedRoutes([...pages, ...posts])} events={EVENT_MAP} />
        ) : (
          <p>Your role cannot see analytics.</p>
        )}
      </Gutter>
    </DefaultTemplate>
  )
}
