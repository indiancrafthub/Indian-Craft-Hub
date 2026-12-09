import type { ReactNode } from 'react'

import { getBrand } from '@/lib/brand'
import { absoluteUrl, getSiteSettings, SERVER_URL } from '@/lib/payload'
import type { Page } from '@/payload-types'
import { socialImage } from '@/site-pages/data'
import { type LayoutData, migrateLayout, walk } from '@/site-pages/layout'
import { breadcrumbsFor, faqItems } from '@/site-pages/crumbs'
import { buildPageSchema, jsonLdString } from '@/site-pages/schema'

import { buildMeta } from './meta'
import { loadMedia, RenderLayout } from './render'
import { Breadcrumbs } from './ui'

/** JSON-LD for a page (also shown in the studio's Schema tab). */
export async function pageSchema(page: Page, data: LayoutData) {
  const [settings, brand, image] = await Promise.all([getSiteSettings(), getBrand(), socialImage(page)])
  const showCrumbs = data.root.props.breadcrumbs !== false
  return buildPageSchema({
    role: page.role ?? 'standard',
    title: page.seo?.metaTitle || page.title,
    path: page.path || '/',
    description: page.seo?.metaDescription || settings.defaultMetaDescription || undefined,
    siteName: settings.siteName ?? '',
    origin: SERVER_URL,
    logoUrl: brand.logoUrl,
    imageUrl: image?.url ?? null,
    breadcrumbs: showCrumbs ? breadcrumbsFor(page) : null,
    faq: faqItems(data),
    dateModified: page.updatedAt,
    language: brand.language,
    schemaType: page.pageSchema?.type,
    rating: page.pageSchema,
  })
}

/**
 * The page template: breadcrumbs, the page H1 (unless a block provides it), the builder layout and
 * JSON-LD. Used for live pages and private previews alike.
 */
export async function PageView({ page, listing, belowTitle, preview }: { page: Page; listing?: ReactNode; belowTitle?: ReactNode; preview?: boolean }) {
  const data = migrateLayout(page.layout, page.role)
  const [settings, media, schema] = await Promise.all([getSiteSettings(), loadMedia(data), pageSchema(page, data)])
  const meta = buildMeta(data, {
    editing: false,
    role: page.role ?? 'standard',
    pageTitle: page.title,
    sourcePath: page.path || '/',
    siteName: settings.siteName ?? '',
    tagline: settings.tagline ?? '',
    media,
  })
  const crumbs = data.root.props.breadcrumbs !== false ? breadcrumbsFor(page) : null
  const templateH1 = (data.root.props.titleDisplay ?? 'template') === 'template'

  return (
    <article data-page-id={page.id}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema.json) }} />
      {crumbs ? <Breadcrumbs items={crumbs} /> : null}
      {templateH1 || belowTitle ? (
        <header className="mb-8">
          {templateH1 ? <h1 className="font-serif text-4xl leading-tight text-stone-900 sm:text-5xl">{page.title}</h1> : null}
          {belowTitle}
        </header>
      ) : null}
      <RenderLayout data={data} meta={meta} extras={{ listing, legacy: page.legacyContent, preview }} />
      {/* The blog listing always appears, even if the editor removed its block. */}
      {listing && !hasListingBlock(data) ? listing : null}
    </article>
  )
}

const hasListingBlock = (data: LayoutData) => {
  let found = false
  walk(data, (n) => {
    if (n.type === 'PostListing') found = true
  })
  return found
}

export { absoluteUrl, breadcrumbsFor, faqItems }
