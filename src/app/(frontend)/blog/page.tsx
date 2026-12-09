import type { Metadata } from 'next'

import { PageView } from '@/builder/PageView'
import { PostListing } from '@/components/PostListing'
import { pageForMetadata, resolveListing } from '@/lib/listing'
import { pageHref } from '@/lib/pagination'
import { getLivePage, pageMetadata } from '@/site-pages/data'

export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const page = await pageForMetadata(searchParams)
  const canonical = pageHref('/blog', page)
  // A published Blog page (Pages → Blog) supplies the title, description and intro sections.
  const designed = await getLivePage('/blog')
  if (designed) {
    const meta = await pageMetadata(designed, { canonicalPath: canonical })
    const t = (meta.title as { absolute: string }).absolute
    return { ...meta, title: { absolute: page > 1 ? `${t} – page ${page}` : t }, alternates: { canonical: designed.seo?.canonicalUrl && page === 1 ? designed.seo.canonicalUrl : canonical } }
  }
  return {
    title: page > 1 ? `Blog – page ${page}` : 'Blog',
    description: 'Every story on the blog, newest first.',
    alternates: { canonical },
    openGraph: { url: canonical },
  }
}

export default async function BlogPage({ searchParams }: Props) {
  const { page, listing, mode, dateOpts } = await resolveListing('/blog', searchParams)
  const count = (
    <p className="mt-2 text-stone-600">
      {listing.totalDocs} {listing.totalDocs === 1 ? 'story' : 'stories'}
      {page > 1 ? ` · page ${page} of ${listing.totalPages}` : ''}
    </p>
  )
  const list = <PostListing basePath="/blog" listing={listing} mode={mode} dateOpts={dateOpts} />

  // The designed Blog page keeps exactly one working listing (at its listing block).
  const designed = await getLivePage('/blog')
  if (designed) return <PageView page={designed} listing={list} belowTitle={count} />

  return (
    <>
      <header className="mb-10">
        <h1 className="font-serif text-4xl text-stone-900">Blog</h1>
        <p className="mt-2 text-stone-600">
          {listing.totalDocs} {listing.totalDocs === 1 ? 'story' : 'stories'}
          {page > 1 ? ` · page ${page} of ${listing.totalPages}` : ''}
        </p>
      </header>
      <PostListing basePath="/blog" listing={listing} mode={mode} dateOpts={dateOpts} />
    </>
  )
}
