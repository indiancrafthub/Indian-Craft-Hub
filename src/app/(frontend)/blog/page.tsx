import type { Metadata } from 'next'

import { PostListing } from '@/components/PostListing'
import { pageForMetadata, resolveListing } from '@/lib/listing'
import { pageHref } from '@/lib/pagination'

export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const page = await pageForMetadata(searchParams)
  const canonical = pageHref('/blog', page)
  return {
    title: page > 1 ? `Blog – page ${page}` : 'Blog',
    description: 'Every story on Indian Craft Hub: textiles, pottery, block printing, metalwork and the artisans behind them.',
    alternates: { canonical },
    openGraph: { url: canonical },
  }
}

export default async function BlogPage({ searchParams }: Props) {
  const { page, listing, mode } = await resolveListing('/blog', searchParams)

  return (
    <>
      <header className="mb-10">
        <h1 className="font-serif text-4xl text-stone-900">Blog</h1>
        <p className="mt-2 text-stone-600">
          {listing.totalDocs} {listing.totalDocs === 1 ? 'story' : 'stories'}
          {page > 1 ? ` · page ${page} of ${listing.totalPages}` : ''}
        </p>
      </header>
      <PostListing basePath="/blog" listing={listing} mode={mode} />
    </>
  )
}
