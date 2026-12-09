import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'

import { PageView } from '@/builder/PageView'
import { findRedirect } from '@/lib/payload'
import { getLivePage, pageMetadata } from '@/site-pages/data'
import { RESERVED_SLUGS, SLUG_RE } from '@/site-pages/paths'

/**
 * Custom pages such as /our-story and /faq. Rendered on first request, then served from the
 * full-page cache until the page (or a form, menu or setting it shows) changes.
 */
export const revalidate = 3600
export const dynamicParams = true
export async function generateStaticParams() {
  return []
}

type Props = { params: Promise<{ slug: string }> }

async function load(slug: string) {
  if (!SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) notFound()
  const page = await getLivePage(`/${slug}`)
  if (page) return page
  const redirect = await findRedirect(`/${slug}`)
  if (redirect?.to) permanentRedirect(redirect.to)
  notFound()
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(await load((await params).slug))
}

export default async function CustomPage({ params }: Props) {
  return <PageView page={await load((await params).slug)} />
}
