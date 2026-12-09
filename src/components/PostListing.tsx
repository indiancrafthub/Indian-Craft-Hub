import Link from 'next/link'

import { toCardData } from '@/lib/cards'
import type { DateOpts } from '@/lib/format'
import { pageHref } from '@/lib/pagination'
import type { ListingPage } from '@/lib/payload'

import { LoadMore } from './LoadMore'
import { Pagination } from './Pagination'
import { PostCard } from './PostCard'

type Props = {
  basePath: string
  listing: ListingPage
  mode: 'pagination' | 'load-more'
  categoryId?: number | string
  dateOpts?: DateOpts
}

export function PostListing({ basePath, listing, mode, categoryId, dateOpts }: Props) {
  if (listing.docs.length === 0) {
    return <p className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-stone-500">No posts published yet.</p>
  }

  return (
    <>
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {listing.docs.map((post) => (
          <PostCard key={post.id} post={toCardData(post, dateOpts)} />
        ))}
      </div>

      {mode === 'load-more' ? (
        <>
          {/* Someone who landed on ?page=N without JS can still go back. */}
          {listing.hasPrevPage ? (
            <p className="mt-8 text-center">
              <Link rel="prev" href={pageHref(basePath, listing.page - 1)} className="text-sm text-orange-800 hover:underline">
                ← Newer posts
              </Link>
            </p>
          ) : null}
          {listing.hasNextPage ? (
            <LoadMore key={`${basePath}-${listing.page}`} basePath={basePath} nextPage={listing.page + 1} categoryId={categoryId} />
          ) : null}
        </>
      ) : (
        <Pagination basePath={basePath} page={listing.page} totalPages={listing.totalPages} />
      )}
    </>
  )
}
