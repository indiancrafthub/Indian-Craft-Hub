import { notFound, permanentRedirect } from 'next/navigation'

import { parsePageParam } from './pagination'
import { getPublishedPosts, getSiteSettings } from './payload'

type SearchParams = Promise<Record<string, string | string[] | undefined>>

/** Resolve ?page= for a listing route: 404 for junk or out-of-range, redirect ?page=1 to the base path. */
export async function resolveListing(basePath: string, searchParams: SearchParams, categoryId?: number | string) {
  const parsed = parsePageParam((await searchParams).page)
  if (parsed === null) notFound()
  if (parsed === 'redirect-to-first') permanentRedirect(basePath)

  const settings = await getSiteSettings()
  const listing = await getPublishedPosts(parsed, settings.postsPerPage || 6, categoryId)

  if (parsed > 1 && parsed > listing.totalPages) notFound()

  const dateOpts = { dateFormat: settings.dateFormat, timezone: settings.timezone }
  return { page: parsed, listing, mode: settings.listingMode ?? 'pagination', dateOpts } as const
}

/** Validated page number for metadata (canonical); falls back to 1. */
export async function pageForMetadata(searchParams: SearchParams) {
  const parsed = parsePageParam((await searchParams).page)
  return typeof parsed === 'number' ? parsed : 1
}
