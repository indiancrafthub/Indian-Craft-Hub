import type { CardData } from '@/components/PostCard'
import type { Media, Post } from '@/payload-types'

import { formatDate } from './format'

const asMedia = (value: Post['coverImage']): Media | null =>
  value && typeof value === 'object' ? value : null

export function toCardData(post: Post): CardData {
  const category = post.category && typeof post.category === 'object' ? post.category : null
  const image = asMedia(post.coverImage)
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt ?? '',
    date: formatDate(post.publishedAt),
    categoryName: category?.name,
    categorySlug: category?.slug,
    imageUrl: image?.sizes?.card?.url ?? image?.url ?? undefined,
    imageAlt: image?.alt,
  }
}
