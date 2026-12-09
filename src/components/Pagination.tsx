import Link from 'next/link'

import { pageHref } from '@/lib/pagination'

type Props = { basePath: string; page: number; totalPages: number }

export function Pagination({ basePath, page, totalPages }: Props) {
  if (totalPages <= 1) return null
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1)

  return (
    <nav aria-label="Pagination" className="mt-12 flex flex-wrap items-center justify-center gap-2" data-listing-mode="pagination">
      {page > 1 ? (
        <Link rel="prev" href={pageHref(basePath, page - 1)} className="rounded-full border border-stone-300 px-4 py-2 text-sm hover:border-orange-800 hover:text-orange-800">
          ← Previous
        </Link>
      ) : null}
      {pages.map((p) =>
        p === page ? (
          <span key={p} aria-current="page" className="rounded-full bg-orange-800 px-4 py-2 text-sm font-semibold text-white">
            {p}
          </span>
        ) : (
          <Link key={p} href={pageHref(basePath, p)} className="rounded-full border border-stone-300 px-4 py-2 text-sm hover:border-orange-800 hover:text-orange-800">
            {p}
          </Link>
        ),
      )}
      {page < totalPages ? (
        <Link rel="next" href={pageHref(basePath, page + 1)} className="rounded-full border border-stone-300 px-4 py-2 text-sm hover:border-orange-800 hover:text-orange-800">
          Next →
        </Link>
      ) : null}
    </nav>
  )
}
