'use server'

import type { CardData } from '@/components/PostCard'
import { toCardData } from '@/lib/cards'
import { getPublishedPosts, getSiteSettings } from '@/lib/payload'

/** Used by the "Load more" button. Only ever returns published posts. */
export async function loadMorePosts(
  page: number,
  categoryId?: number | string,
): Promise<{ cards: CardData[]; hasNextPage: boolean; page: number }> {
  const safePage = Number.isInteger(page) && page > 0 && page < 100000 ? page : 1
  const settings = await getSiteSettings()
  const result = await getPublishedPosts(safePage, settings.postsPerPage || 6, categoryId)
  return { cards: result.docs.map((p) => toCardData(p, settings)), hasNextPage: result.hasNextPage, page: result.page }
}
