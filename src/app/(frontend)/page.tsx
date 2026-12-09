import type { Metadata } from 'next'
import Link from 'next/link'

import { PageView } from '@/builder/PageView'
import { PostCard } from '@/components/PostCard'
import { toCardData } from '@/lib/cards'
import { getPublishedPosts, getSiteSettings } from '@/lib/payload'
import { getLivePage, pageMetadata } from '@/site-pages/data'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  // A published Home page (Pages → Home) replaces the built-in home layout.
  const page = await getLivePage('/')
  if (page) return pageMetadata(page, { canonicalPath: '/' })
  const settings = await getSiteSettings()
  return {
    title: { absolute: [settings.siteName, settings.tagline].filter(Boolean).join(': ') || 'Home' },
    alternates: { canonical: '/' },
    openGraph: { url: '/' },
  }
}

export default async function HomePage() {
  const page = await getLivePage('/')
  if (page) return <PageView page={page} />
  const [settings, latest] = await Promise.all([getSiteSettings(), getPublishedPosts(1, 6)])

  return (
    <>
      <section className="rounded-3xl bg-gradient-to-br from-orange-900 via-orange-800 to-rose-800 px-6 py-14 text-white sm:px-12">
        <h1 className="max-w-3xl font-serif text-4xl leading-tight sm:text-5xl">{settings.siteName}</h1>
        {settings.tagline ? <p className="mt-4 max-w-2xl text-lg text-orange-50/90">{settings.tagline}</p> : null}
        <Link href="/blog" className="mt-8 inline-block rounded-full bg-white px-6 py-3 text-sm font-semibold text-orange-900 hover:bg-orange-50">
          Read the blog
        </Link>
      </section>

      <section className="mt-14" aria-labelledby="latest-heading">
        <div className="mb-6 flex items-baseline justify-between">
          <h2 id="latest-heading" className="font-serif text-3xl text-stone-900">
            Latest stories
          </h2>
          <Link href="/blog" className="text-sm font-medium text-orange-800 hover:underline">
            All posts →
          </Link>
        </div>
        {latest.docs.length ? (
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {latest.docs.map((post) => (
              <PostCard key={post.id} post={toCardData(post, settings)} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-stone-500">No posts published yet.</p>
        )}
      </section>
    </>
  )
}
