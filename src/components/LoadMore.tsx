'use client'

import { useState, useTransition } from 'react'

import { loadMorePosts } from '@/app/(frontend)/actions'
import { pageHref } from '@/lib/pagination'

import { type CardData, PostCard } from './PostCard'

type Props = {
  basePath: string
  nextPage: number
  categoryId?: number | string
}

/**
 * Progressive enhancement: the button is a real link to ?page=N, so it works without
 * JavaScript and for crawlers. With JavaScript, it appends the next page in place.
 */
export function LoadMore({ basePath, nextPage: initialNext, categoryId }: Props) {
  const [cards, setCards] = useState<CardData[]>([])
  const [nextPage, setNextPage] = useState<number | null>(initialNext)
  const [error, setError] = useState(false)
  const [pending, startTransition] = useTransition()

  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (nextPage === null || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    startTransition(async () => {
      try {
        const result = await loadMorePosts(nextPage, categoryId)
        setCards((prev) => [...prev, ...result.cards])
        setNextPage(result.hasNextPage ? result.page + 1 : null)
        setError(false)
      } catch {
        setError(true)
      }
    })
  }

  return (
    <>
      {cards.length > 0 ? (
        <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <PostCard key={card.id} post={card} />
          ))}
        </div>
      ) : null}
      <div className="mt-10 flex flex-col items-center gap-2" data-listing-mode="load-more">
        {nextPage !== null ? (
          <a
            href={pageHref(basePath, nextPage)}
            onClick={onClick}
            aria-busy={pending}
            className="rounded-full bg-orange-800 px-6 py-3 text-sm font-semibold text-white shadow hover:bg-orange-900 aria-busy:opacity-60"
          >
            {pending ? 'Loading…' : 'Load more'}
          </a>
        ) : (
          <p className="text-sm text-stone-500">You’ve reached the end.</p>
        )}
        {error ? <p className="text-sm text-red-700">Couldn’t load more posts. The link still works: click again.</p> : null}
      </div>
    </>
  )
}
