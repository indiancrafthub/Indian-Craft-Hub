import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'

import { PageView } from '@/builder/PageView'
import { staffUser } from '@/auth/roles'
import { PostListing } from '@/components/PostListing'
import { getPayloadClient, getPublishedPosts, getSiteSettings } from '@/lib/payload'
import { getDraftPage } from '@/site-pages/data'

/** Private draft preview: signed-in staff only, never cached, never indexed. */
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Page preview', robots: { index: false, follow: false } }

type Props = { params: Promise<{ id: string }> }

export default async function PagePreview({ params }: Props) {
  const { id } = await params
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  if (!staffUser({ user })) redirect(`/auth?next=${encodeURIComponent(`/preview/pages/${id}`)}`)
  const page = await getDraftPage(id, user)
  if (!page) notFound()

  let listing = null
  if (page.role === 'blog') {
    const settings = await getSiteSettings()
    const posts = await getPublishedPosts(1, settings.postsPerPage || 6)
    listing = <PostListing basePath="/blog" listing={posts} mode={settings.listingMode ?? 'pagination'} dateOpts={{ dateFormat: settings.dateFormat, timezone: settings.timezone }} />
  }

  return (
    <>
      <p role="status" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        Preview of the latest draft{page._status === 'published' ? '' : ' (not published)'}. Only signed-in staff can see this. Forms are shown but cannot be submitted here.
      </p>
      <PageView page={page} listing={listing} preview />
    </>
  )
}
