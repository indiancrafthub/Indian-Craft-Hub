import { type JSXConvertersFunction, RichText } from '@payloadcms/richtext-lexical/react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'

import { FormEmbed } from '@/components/forms/FormEmbed'
import { formatDate } from '@/lib/format'
import { absoluteUrl, findRedirect, getPostBySlug, getSiteSettings } from '@/lib/payload'
import type { Media, Post } from '@/payload-types'
import { resolveMeta, toNextMetadata } from '@/site-pages/metadata'
import { ratingDecision } from '@/site-pages/schema'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

/** Post content with "Form" blocks rendered as live forms (entries record this post as their source). */
const contentConverters =
  (sourcePath: string, pageTitle: string): JSXConvertersFunction =>
  ({ defaultConverters }) => ({
    ...defaultConverters,
    blocks: {
      formEmbed: ({ node }: { node: { fields: { form?: number | { id: number } | null; heading?: string | null } } }) => {
        const ref = node.fields.form
        const formId = ref && typeof ref === 'object' ? ref.id : ref
        return formId ? <FormEmbed formId={formId} sourcePath={sourcePath} pageTitle={pageTitle} heading={node.fields.heading} /> : null
      },
    },
  })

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
  const r = await resolveMeta({
    kind: 'post',
    title: post.title,
    composedTitle: post.seo?.metaTitle ? `${post.seo.metaTitle}${settings.siteName ? ` | ${settings.siteName}` : ''}` : `${post.title}${settings.siteName ? ` | ${settings.siteName}` : ''}`,
    path: `/blog/${post.slug}`,
    seo: post.seo as Record<string, unknown>,
    excerpt: post.excerpt,
    contentImage: asMedia(post.coverImage),
  })
  return toNextMetadata(r, { publishedTime: post.publishedAt, modifiedTime: post.updatedAt })
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params
  const post = await loadPost(slug)
  const settings = await getSiteSettings()

  const category = post.category && typeof post.category === 'object' ? post.category : null
  const author = post.author && typeof post.author === 'object' ? post.author : null
  const cover = asMedia(post.coverImage)

  const url = absoluteUrl(`/blog/${post.slug}`)
  const rating = ratingDecision(post.pageSchema, { role: 'post', pageTitle: post.title, itemId: `${url}#item` })
  const posting: Record<string, unknown> = {
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    headline: post.title,
    description: post.seo?.metaDescription || post.excerpt || undefined,
    datePublished: post.publishedAt ?? undefined,
    dateModified: post.updatedAt,
    mainEntityOfPage: url,
    url,
    image: cover?.url ? absoluteUrl(cover.url) : undefined,
    author: author?.name ? { '@type': 'Person', name: author.name } : undefined,
    publisher: settings.siteName ? { '@type': 'Organization', name: settings.siteName, url: absoluteUrl('/') } : undefined,
    articleSection: category?.name,
    keywords: post.tags?.length ? post.tags.join(', ') : undefined,
    breadcrumb: { '@id': `${url}#breadcrumb` },
    ...(rating.markup ? { about: { '@id': `${url}#item` } } : {}),
  }
  const crumbs = [
    { name: 'Home', item: absoluteUrl('/') },
    { name: 'Blog', item: absoluteUrl('/blog') },
    ...(category ? [{ name: category.name, item: absoluteUrl(`/category/${category.slug}`) }] : []),
    { name: post.seo?.breadcrumbTitle || post.title, item: url },
  ]
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      posting,
      { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item })) },
      ...(rating.markup ? [rating.markup] : []),
    ],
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
          {post.publishedAt ? <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, settings)}</time> : null}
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

      <RichText data={post.content} converters={contentConverters(`/blog/${post.slug}`, post.title)} className="prose prose-stone prose-lg max-w-none prose-headings:font-serif prose-a:text-orange-800" />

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
