import { notFound } from 'next/navigation'

import { getBrand } from '@/lib/brand'
import { getSiteSettings, NOINDEX, SERVER_URL } from '@/lib/payload'
import { migrateLayout } from '@/site-pages/layout'
import { hydrateSeoMedia, schemaFields } from '@/site-pages/seoMedia'
import { pageState } from '@/site-pages/state'
import { studioUser } from '@/studio/server'
import { Studio } from '@/studio/Studio'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ block?: string }> }

export default async function StudioPage({ params, searchParams }: Props) {
  const { id } = await params
  const { block } = await searchParams
  const { payload, user, perms } = await studioUser(`/studio/pages/${id}`)
  if (!perms.open) return <p style={{ padding: 24 }}>Your role cannot edit pages.</p>
  if (!/^\d+$/.test(id)) notFound()

  const page = await payload.findByID({ collection: 'pages', id, draft: true, depth: 0, overrideAccess: false, user: user as never, trash: true, disableErrors: true })
  if (!page) notFound()
  const [status, settings, brand, seoSettings] = await Promise.all([pageState(payload, page.id, user), getSiteSettings(), getBrand(), payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true })])

  const seo = await hydrateSeoMedia(payload, page.seo as Record<string, unknown>)

  return (
    <Studio
      pageId={page.id}
      doc={{ title: page.title ?? '', slug: page.slug ?? '', role: page.role ?? 'standard', seo, schema: schemaFields(page.pageSchema) }}
      layout={migrateLayout(page.layout, page.role)}
      status={status}
      perms={perms}
      focusBlock={block ?? null}
      site={{
        siteName: settings.siteName ?? '',
        tagline: settings.tagline ?? '',
        origin: SERVER_URL,
        logoUrl: brand.logoUrl,
        language: brand.language,
        defaultDescription: settings.defaultMetaDescription ?? '',
        noindexEnv: NOINDEX,
        defaultIndexing: seoSettings.defaults?.indexing ?? 'index',
        defaultFollowing: seoSettings.defaults?.following ?? 'follow',
      }}
    />
  )
}
