import type { MetadataRoute } from 'next'

import { absoluteUrl, getPayloadClient } from '@/lib/payload'
import { effectiveRobots } from '@/site-pages/robots'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const payload = await getPayloadClient()

  const [posts, categories, pages, seoSettings] = await Promise.all([
    payload.find({
      collection: 'posts',
      where: { _status: { equals: 'published' } },
      draft: false,
      overrideAccess: false,
      pagination: false,
      depth: 0,
      select: { slug: true, updatedAt: true, category: true, seo: true },
      sort: '-publishedAt',
    }),
    payload.find({
      collection: 'categories',
      pagination: false,
      depth: 0,
      select: { slug: true, updatedAt: true },
    }),
    // Pages: published, indexable, included in the sitemap and canonical to themselves.
    payload.find({
      collection: 'pages',
      where: { _status: { equals: 'published' } },
      draft: false,
      overrideAccess: false,
      pagination: false,
      depth: 0,
      select: { path: true, updatedAt: true, seo: true },
    }),
    payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true }),
  ])
  const defaults = seoSettings.defaults ?? {}
  // Same rules as the page <head> (environment noindex is ignored here so the sitemap can be checked locally).
  type SeoLike = { robotsIndex?: string | null; robotsFollow?: string | null; noindex?: boolean | null; inSitemap?: boolean | null; canonicalUrl?: string | null } | null | undefined
  const listed = (seo: SeoLike, path: string) =>
    effectiveRobots({ index: seo?.robotsIndex, follow: seo?.robotsFollow, legacyNoindex: seo?.noindex, siteIndex: defaults.indexing, siteFollow: defaults.following, envNoindex: false, path }).index && seo?.inSitemap !== false
  posts.docs = posts.docs.filter((p) => listed(p.seo as SeoLike, `/blog/${p.slug}`) && (!p.seo?.canonicalUrl || p.seo.canonicalUrl === `/blog/${p.slug}` || p.seo.canonicalUrl === absoluteUrl(`/blog/${p.slug}`)))
  pages.docs = pages.docs.filter((p) => listed(p.seo as SeoLike, p.path ?? '/'))

  const latest = posts.docs[0]?.updatedAt ? new Date(posts.docs[0].updatedAt) : new Date()

  // Only list categories that have at least one published post.
  const usedCategoryIds = new Set(posts.docs.map((p) => (typeof p.category === 'object' ? p.category?.id : p.category)))

  const self = (p: { path?: string | null; seo?: { canonicalUrl?: string | null } | null }) => {
    const c = p.seo?.canonicalUrl
    return !c || c === p.path || c === absoluteUrl(p.path ?? '/')
  }
  const pageDocs = pages.docs.filter(self)
  const byPath = new Map(pages.docs.map((p) => [p.path, p]))
  const newer = (a: Date, b?: string | null) => (b && new Date(b) > a ? new Date(b) : a)
  // Home and Blog are always listed (unless their page is set to noindex / left out of the sitemap).
  const excluded = async (path: string) => {
    const r = await payload.find({ collection: 'pages', where: { and: [{ path: { equals: path } }, { _status: { equals: 'published' } }] }, draft: false, limit: 1, depth: 0, select: { seo: true, path: true } })
    const d = r.docs[0]
    return Boolean(d && (!listed(d.seo as SeoLike, path) || !self(d)))
  }
  const [homeOut, blogOut] = await Promise.all([excluded('/'), excluded('/blog')])

  return [
    ...(homeOut ? [] : [{ url: absoluteUrl('/'), lastModified: newer(latest, byPath.get('/')?.updatedAt), changeFrequency: 'daily' as const, priority: 1 }]),
    ...(blogOut ? [] : [{ url: absoluteUrl('/blog'), lastModified: newer(latest, byPath.get('/blog')?.updatedAt), changeFrequency: 'daily' as const, priority: 0.9 }]),
    ...pageDocs
      .filter((p) => p.path && p.path !== '/' && p.path !== '/blog')
      .map((p) => ({ url: absoluteUrl(p.path!), lastModified: new Date(p.updatedAt), changeFrequency: 'monthly' as const, priority: 0.7 })),
    ...posts.docs.map((post) => ({
      url: absoluteUrl(`/blog/${post.slug}`),
      lastModified: new Date(post.updatedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
    ...categories.docs
      .filter((c) => usedCategoryIds.has(c.id))
      .map((category) => ({
        url: absoluteUrl(`/category/${category.slug}`),
        lastModified: new Date(category.updatedAt),
        changeFrequency: 'weekly' as const,
        priority: 0.6,
      })),
  ]
}
