import type { MetadataRoute } from 'next'

import { absoluteUrl, getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const payload = await getPayloadClient()

  const [posts, categories] = await Promise.all([
    payload.find({
      collection: 'posts',
      where: { and: [{ _status: { equals: 'published' } }, { 'seo.noindex': { not_equals: true } }] },
      draft: false,
      overrideAccess: false,
      pagination: false,
      depth: 0,
      select: { slug: true, updatedAt: true, category: true },
      sort: '-publishedAt',
    }),
    payload.find({
      collection: 'categories',
      pagination: false,
      depth: 0,
      select: { slug: true, updatedAt: true },
    }),
  ])

  const latest = posts.docs[0]?.updatedAt ? new Date(posts.docs[0].updatedAt) : new Date()

  // Only list categories that have at least one published post.
  const usedCategoryIds = new Set(posts.docs.map((p) => (typeof p.category === 'object' ? p.category?.id : p.category)))

  return [
    { url: absoluteUrl('/'), lastModified: latest, changeFrequency: 'daily', priority: 1 },
    { url: absoluteUrl('/blog'), lastModified: latest, changeFrequency: 'daily', priority: 0.9 },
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
