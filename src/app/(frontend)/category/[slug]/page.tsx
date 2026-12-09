import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PostListing } from '@/components/PostListing'
import { pageForMetadata, resolveListing } from '@/lib/listing'
import { pageHref } from '@/lib/pagination'
import { getCategoryBySlug } from '@/lib/payload'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params
  const category = await getCategoryBySlug(slug)
  if (!category) notFound()
  const page = await pageForMetadata(searchParams)
  const canonical = pageHref(`/category/${category.slug}`, page)
  return {
    title: page > 1 ? `${category.name} – page ${page}` : category.name,
    description: category.description ?? `Stories about ${category.name}.`,
    alternates: { canonical },
    openGraph: { url: canonical },
  }
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params
  const category = await getCategoryBySlug(slug)
  if (!category) notFound()

  const basePath = `/category/${category.slug}`
  const { listing, mode, dateOpts } = await resolveListing(basePath, searchParams, category.id)

  return (
    <>
      <header className="mb-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-orange-800">Category</p>
        <h1 className="mt-1 font-serif text-4xl text-stone-900">{category.name}</h1>
        {category.description ? <p className="mt-3 max-w-2xl text-stone-600">{category.description}</p> : null}
      </header>
      <PostListing basePath={basePath} listing={listing} mode={mode} categoryId={category.id} dateOpts={dateOpts} />
    </>
  )
}
