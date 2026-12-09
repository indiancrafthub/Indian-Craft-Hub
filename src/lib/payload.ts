import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { cache } from 'react'

import type { Category, Post, SiteSetting } from '@/payload-types'

export const getPayloadClient = () => getPayload({ config: configPromise })

export { absoluteUrl, NOINDEX, SERVER_URL } from './env'

/** Published posts only: the public site never asks for drafts. */
const PUBLISHED = { _status: { equals: 'published' } } as const

const SETTINGS_DEFAULTS = {
  siteName: 'Indian Craft Hub',
  listingMode: 'pagination',
  postsPerPage: 6,
} as const

/** Site Settings global, with safe defaults if it has never been saved in the admin. */
export const getSiteSettings = cache(async (): Promise<SiteSetting> => {
  const payload = await getPayloadClient()
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
  return {
    ...settings,
    siteName: settings.siteName || SETTINGS_DEFAULTS.siteName,
    listingMode: settings.listingMode || SETTINGS_DEFAULTS.listingMode,
    postsPerPage: settings.postsPerPage || SETTINGS_DEFAULTS.postsPerPage,
  }
})

export type ListingPage = {
  docs: Post[]
  page: number
  totalPages: number
  totalDocs: number
  hasNextPage: boolean
  hasPrevPage: boolean
}

export const getPublishedPosts = cache(
  async (page: number, limit: number, categoryId?: number | string): Promise<ListingPage> => {
    const payload = await getPayloadClient()
    const result = await payload.find({
      collection: 'posts',
      where: categoryId
        ? { and: [PUBLISHED, { category: { equals: categoryId } }] }
        : PUBLISHED,
      sort: '-publishedAt',
      page,
      limit,
      depth: 1,
      draft: false,
      overrideAccess: false,
    })
    return {
      docs: result.docs,
      page: result.page ?? page,
      totalPages: result.totalPages,
      totalDocs: result.totalDocs,
      hasNextPage: result.hasNextPage,
      hasPrevPage: result.hasPrevPage,
    }
  },
)

export const getPostBySlug = cache(async (slug: string): Promise<Post | null> => {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'posts',
    where: { and: [PUBLISHED, { slug: { equals: slug } }] },
    limit: 1,
    depth: 2,
    draft: false,
    overrideAccess: false,
  })
  return result.docs[0] ?? null
})

export const getCategoryBySlug = cache(async (slug: string): Promise<Category | null> => {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'categories',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
  })
  return result.docs[0] ?? null
})

export const getAllCategories = cache(async (): Promise<Category[]> => {
  const payload = await getPayloadClient()
  const result = await payload.find({ collection: 'categories', sort: 'name', limit: 100, depth: 0 })
  return result.docs
})

export const findRedirect = cache(async (path: string) => {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'redirects',
    where: { from: { equals: path } },
    limit: 1,
    depth: 0,
  })
  return result.docs[0] ?? null
})
