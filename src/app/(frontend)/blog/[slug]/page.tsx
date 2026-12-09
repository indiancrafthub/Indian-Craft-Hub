import { RichText } from '@payloadcms/richtext-lexical/react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'

import { formatDate } from '@/lib/format'
import { absoluteUrl, findRedirect, getPostBySlug, getSiteSettings } from '@/lib/payload'
import type { Media, Post } from '@/payload-types'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

const asMedia = (value: unknown): Media | null => (value && typeof value === 'object' ? (value as Media) : null)

/** Published post, or follow a slug redirect (308), or 404. Drafts never resolve here. */
async function loadPost(slug: string): Promise<Post> {
  const post = await getPostBySlug(slug)
  if (post) return post
  const redirect = await findRedirect(`/blog/${slug}`)
  if (redirect?.to) permanentRedirect(redirect.to)
  notFound()
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const post = await loadPost(slug)
  const settings = await getSiteSettings()
  const image = asMedia(post.seo?.ogImage) ?? asMedia(post.coverImage)
  const description = post.seo?.metaDescription || post.excerpt || settings.defaultMetaDescription || undefined
  // Editors may override the canonical URL or hide a post from search engines (SEO Helpers can only suggest).
  const canonical = post.seo?.canonicalUrl || `/blog/${post.slug}`

  return {
    title: post.seo?.metaTitle || post.title,
    description,
    alternates: { canonical },
    ...(post.seo?.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: 'article',
      url: canonical,
      title: post.seo?.metaTitle || post.title,
      description,
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt,
      images: image?.url ? [{ url: image.sizes?.hero?.url ?? image.url, alt: image.alt }] : undefined,
    },
    twitter: { card: image?.url ? 'summary_large_image' : 'summary' },
  }
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params
  const post = await loadPost(slug)
  const settings = await getSiteSettings()

  const category = post.category && typeof post.category === 'object' ? post.category : null
  const author = post.author && typeof post.author === 'object' ? post.author : null
  const cover = asMedia(post.coverImage)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.seo?.metaDescription || post.excerpt || undefined,
    datePublished: post.publishedAt ?? undefined,
    dateModified: post.updatedAt,
    mainEntityOfPage: absoluteUrl(`/blog/${post.slug}`),
    url: absoluteUrl(`/blog/${post.slug}`),
    image: cover?.url ? absoluteUrl(cover.url) : undefined,
    author: author?.name ? { '@type': 'Person', name: author.name } : undefined,
    publisher: settings.siteName ? { '@type': 'Organization', name: settings.siteName, url: absoluteUrl('/') } : undefined,
    articleSection: category?.name,
    keywords: post.tags?.length ? post.tags.join(', ') : undefined,
  }

  return (
    <article className="mx-auto max-w-3xl">
      <script
        type="application/ld+json"
        // JSON.stringify output with "<" escaped cannot break out of the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <header className="mb-8">
        <div className="flex flex-wrap items-center gap-3 text-sm text-stone-500">
          {category ? (
            <Link href={`/category/${category.slug}`} className="font-semibold uppercase tracking-wide text-orange-800 hover:underline">
              {category.name}
            </Link>
          ) : null}
          {post.publishedAt ? <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time> : null}
          {author?.name ? <span>by {author.name}</span> : null}
        </div>
        <h1 className="mt-3 font-serif text-4xl leading-tight text-stone-900 sm:text-5xl">{post.title}</h1>
        {post.excerpt ? <p className="mt-4 text-lg text-stone-600">{post.excerpt}</p> : null}
      </header>

      {cover?.url ? (
        <Image
          src={cover.sizes?.hero?.url ?? cover.url}
          alt={cover.alt}
          width={cover.sizes?.hero?.width ?? cover.width ?? 1600}
          height={cover.sizes?.hero?.height ?? cover.height ?? 900}
          priority
          className="mb-10 w-full rounded-2xl object-cover"
        />
      ) : null}

      <RichText data={post.content} className="prose prose-stone prose-lg max-w-none prose-headings:font-serif prose-a:text-orange-800" />

      {post.tags?.length ? (
        <ul className="mt-10 flex flex-wrap gap-2" aria-label="Tags">
          {post.tags.map((tag) => (
            <li key={tag} className="rounded-full bg-stone-200 px-3 py-1 text-xs text-stone-700">
              {tag}
            </li>
          ))}
        </ul>
      ) : null}

      <p className="mt-12 border-t border-stone-200 pt-6">
        <Link href="/blog" className="text-sm font-medium text-orange-800 hover:underline">
          ← All stories
        </Link>
      </p>
    </article>
  )
}
