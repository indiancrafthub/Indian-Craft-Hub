import type { Metadata } from 'next'
import { unstable_cache } from 'next/cache'
import { cache } from 'react'

import { getPayloadClient, getSiteSettings } from '@/lib/payload'
import type { Media, Page } from '@/payload-types'

import { type LayoutData, migrateLayout, walk } from './layout'
import { PAGES_TAG } from './revalidate'
import { getPublicAnalytics } from '@/analytics/config'

import { resolveMeta, toNextMetadata } from './metadata'
import { composeTitle } from './seo'

/**
 * Published page at a path, from the data cache. Every page save, form change, menu or settings
 * change invalidates the "pages" tag, so visitors never see stale content for long.
 */
const cachedByPath = unstable_cache(
  async (path: string): Promise<Page | null> => {
    const payload = await getPayloadClient()
    const { docs } = await payload.find({ collection: 'pages', where: { and: [{ path: { equals: path } }, { _status: { equals: 'published' } }] }, draft: false, overrideAccess: false, limit: 1, depth: 1 })
    return docs[0] ?? null
  },
  ['live-page-by-path'],
  { tags: [PAGES_TAG], revalidate: 3600 },
)

export const getLivePage = cache((path: string) => cachedByPath(path))

/** Latest draft for staff previews and the studio: never cached. */
export async function getDraftPage(id: number | string, user: unknown): Promise<Page | null> {
  const payload = await getPayloadClient()
  try {
    return await payload.findByID({ collection: 'pages', id, draft: true, depth: 1, overrideAccess: false, user: user as never })
  } catch {
    return null
  }
}

export const getSeoSettings = cache(async () => {
  const payload = await getPayloadClient()
  return payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true })
})

const asMedia = (v: unknown): Media | null => (v && typeof v === 'object' && 'url' in (v as object) ? (v as Media) : null)

/** First image in the layout, used as the social image fallback. */
export function firstLayoutImageId(data: LayoutData): number | null {
  let id: number | null = null
  walk(data, (n) => {
    if (id) return
    const ref = (n.props.image ?? null) as { id?: number } | null
    if (ref && typeof ref === 'object' && ref.id) id = Number(ref.id)
  })
  return id
}

export async function socialImage(page: Page, opts: { skipOg?: boolean } = {}): Promise<Media | null> {
  const og = opts.skipOg ? null : asMedia(page.seo?.ogImage)
  if (og) return og
  const id = firstLayoutImageId(migrateLayout(page.layout, page.role))
  if (!id) return null
  const payload = await getPayloadClient()
  return payload.findByID({ collection: 'media', id, depth: 0, disableErrors: true }) as Promise<Media | null>
}

export const pageTitleTag = (page: Page, siteName: string, tagline?: string | null) =>
  composeTitle({ role: page.role, title: page.title, metaTitle: page.seo?.metaTitle, siteName, tagline })

export async function pageMetadata(page: Page, opts: { canonicalPath?: string } = {}): Promise<Metadata> {
  const r = await pageResolvedMeta(page, opts)
  const [seoSettings, analytics] = await Promise.all([getSeoSettings(), getPublicAnalytics()])
  const home = page.role === 'home'
  return toNextMetadata(r, { verification: home ? seoSettings.googleVerification : null, bing: home ? analytics.bingVerification : null })
}

export async function pageResolvedMeta(page: Page, opts: { canonicalPath?: string } = {}) {
  const [settings, image] = await Promise.all([getSiteSettings(), socialImage(page, { skipOg: true })])
  const path = opts.canonicalPath || page.path || '/'
  return resolveMeta({ kind: 'page', title: page.title, composedTitle: pageTitleTag(page, settings.siteName ?? '', settings.tagline), path, seo: page.seo as Record<string, unknown>, contentImage: image })
}
