/**
 * Shared "SEO & Social" and "Page schema & indexing" fields for Pages and Posts. Field names match
 * the columns Pages already had, so existing values keep working. Empty means "inherit": the
 * resolver (src/site-pages/social.ts, robots.ts) fills in defaults and explains where they come from.
 */
import type { Field, FieldAccess } from 'payload'

import { fieldPublisher } from '../auth/roles'

const urlOrPath = (v: unknown) => !v || /^(https?:\/\/[^\s]+|\/[^\s]*)$/.test(String(v)) || 'Use an absolute URL or a path starting with /.'

export const RATING_ITEM_TYPES = [
  { label: 'None (no rating markup)', value: '' },
  { label: 'Product', value: 'Product' },
  { label: 'Course', value: 'Course' },
  { label: 'Book', value: 'Book' },
  { label: 'Event', value: 'Event' },
  { label: 'Recipe', value: 'Recipe' },
  { label: 'Software application', value: 'SoftwareApplication' },
] as const

export const PAGE_SCHEMA_TYPES = [
  { label: 'Automatic (from the page type)', value: '' },
  { label: 'WebPage', value: 'WebPage' },
  { label: 'AboutPage', value: 'AboutPage' },
  { label: 'ContactPage', value: 'ContactPage' },
  { label: 'CollectionPage', value: 'CollectionPage' },
  { label: 'FAQPage', value: 'FAQPage' },
] as const

const nonNegInt = (label: string) => (v: unknown) => v === null || v === undefined || v === '' || (Number.isInteger(Number(v)) && Number(v) >= 0) || `${label} must be a whole number of 0 or more (leave empty if unknown).`

/** The SEO group. `writers` may edit text/social fields; indexing fields are publisher-only. */
export function seoGroup(opts: { writers: FieldAccess; extraFields?: Field[]; legacyNoindex?: boolean }): Field {
  const w = { create: opts.writers, update: opts.writers }
  const p = { create: fieldPublisher, update: fieldPublisher }
  return {
    name: 'seo',
    label: 'SEO & social',
    type: 'group',
    fields: [
      { name: 'seoTools', type: 'ui', admin: { components: { Field: '/components/admin/seo/SeoTools#SeoTools' } } },
      { name: 'metaTitle', label: 'SEO title', type: 'text', maxLength: 120, access: w, admin: { description: 'Empty = the page title (independent of the visible H1).' } },
      { name: 'metaDescription', label: 'Meta description', type: 'textarea', maxLength: 300, access: w, admin: { description: 'Empty = the excerpt or site default. Aim for 120–160 characters.' } },
      { name: 'keywords', label: 'Keywords (editorial tags)', type: 'text', hasMany: true, maxRows: 15, access: w, admin: { description: 'Editorial metadata only: not used as a ranking signal and not scored.' } },
      { name: 'focusPhrase', label: 'Primary focus phrase', type: 'text', maxLength: 100, access: w },
      { name: 'secondaryPhrases', label: 'Secondary phrases', type: 'text', hasMany: true, maxRows: 5, access: w },
      { name: 'pillar', label: 'Pillar content', type: 'checkbox', defaultValue: false, access: w },
      ...(opts.extraFields ?? []),
      // Open Graph
      { name: 'ogTitle', label: 'Open Graph title', type: 'text', maxLength: 120, access: w },
      { name: 'ogDescription', label: 'Open Graph description', type: 'textarea', maxLength: 300, access: w },
      { name: 'ogType', label: 'Open Graph type', type: 'select', options: [{ label: 'Inherit (website for pages, article for posts)', value: '' }, { label: 'website', value: 'website' }, { label: 'article', value: 'article' }], access: w },
      { name: 'ogSiteName', label: 'Open Graph site name', type: 'text', maxLength: 80, access: w, admin: { description: 'Empty = the site title from Settings.' } },
      { name: 'ogImage', label: 'Social image (legacy single image)', type: 'upload', relationTo: 'media', access: w, admin: { description: 'Kept for older content; the image list below takes priority.' } },
      {
        name: 'ogImages',
        label: 'Open Graph images',
        type: 'array',
        maxRows: 4,
        access: w,
        admin: { description: 'First image is the main share image. 1200×630 works best.' },
        fields: [
          { name: 'image', type: 'upload', relationTo: 'media', required: true },
          { name: 'alt', label: 'ALT text', type: 'text', maxLength: 200, admin: { description: 'Empty = the image’s own ALT text.' } },
        ],
      },
      // Twitter / X
      { name: 'twitterCard', label: 'Twitter/X card', type: 'select', options: [{ label: 'Inherit', value: '' }, { label: 'summary', value: 'summary' }, { label: 'summary_large_image', value: 'summary_large_image' }], access: w },
      { name: 'twitterTitle', label: 'Twitter/X title', type: 'text', maxLength: 120, access: w },
      { name: 'twitterDescription', label: 'Twitter/X description', type: 'textarea', maxLength: 300, access: w },
      { name: 'twitterImage', label: 'Twitter/X image', type: 'upload', relationTo: 'media', access: w },
      { name: 'twitterImageAlt', label: 'Twitter/X image ALT', type: 'text', maxLength: 200, access: w },
      { name: 'breadcrumbTitle', label: 'Breadcrumb title', type: 'text', maxLength: 60, access: w },
      // Indexing (Owner, Admin, Editor). SEO Helpers send proposals instead.
      { name: 'canonicalHelp', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'canonical' } } } } },
      { name: 'canonicalUrl', label: 'Canonical URL', type: 'text', access: p, validate: urlOrPath },
      {
        name: 'robotsIndex',
        label: 'Indexing',
        type: 'select',
        defaultValue: 'inherit',
        options: [
          { label: 'Inherit site default', value: 'inherit' },
          { label: 'Index', value: 'index' },
          { label: 'Noindex', value: 'noindex' },
        ],
        access: p,
      },
      {
        name: 'robotsFollow',
        label: 'Link following',
        type: 'select',
        defaultValue: 'inherit',
        options: [
          { label: 'Inherit site default', value: 'inherit' },
          { label: 'Follow', value: 'follow' },
          { label: 'Nofollow', value: 'nofollow' },
        ],
        access: p,
      },
      { name: 'inSitemap', label: 'Include in sitemap (when indexable)', type: 'checkbox', defaultValue: true, access: p },
      ...(opts.legacyNoindex ? [{ name: 'noindex', type: 'checkbox', defaultValue: false, admin: { hidden: true } } as Field] : []),
      { name: 'proposal', type: 'json', admin: { hidden: true }, access: { create: opts.writers, update: opts.writers } },
    ],
  }
}

/** Page schema: schema type override plus optional, gated rating markup. */
export function pageSchemaGroup(writers: FieldAccess): Field {
  const w = { create: writers, update: writers }
  return {
    name: 'pageSchema',
    label: 'Page schema',
    type: 'group',
    admin: { description: 'Rating markup is only emitted for an eligible reviewed item whose real ratings are visible on the page.' },
    fields: [
      { name: 'type', label: 'Schema type', type: 'select', options: PAGE_SCHEMA_TYPES.map((o) => ({ ...o })), access: w },
      { name: 'name', label: 'Name', type: 'text', maxLength: 160, access: w, admin: { description: 'Name of the reviewed item (or the page, if empty).' } },
      { name: 'itemType', label: 'Reviewed item type', type: 'select', options: RATING_ITEM_TYPES.map((o) => ({ ...o })), access: w },
      { name: 'ratingValue', label: 'RatingValue', type: 'number', min: 0, access: w, admin: { step: 0.1, description: 'Average rating on the scale below.' } },
      { name: 'bestRating', label: 'Best rating', type: 'number', defaultValue: 5, access: w },
      { name: 'worstRating', label: 'Worst rating', type: 'number', defaultValue: 1, access: w },
      { name: 'ratingCount', label: 'RatingCount', type: 'number', min: 0, access: w, validate: nonNegInt('RatingCount'), admin: { description: 'ratingCount = number of ratings. Leave empty if unknown (never treated as 0).' } },
      { name: 'reviewCount', label: 'ReviewCount', type: 'number', min: 0, access: w, validate: nonNegInt('ReviewCount'), admin: { description: 'reviewCount = number of written reviews. Leave empty if unknown.' } },
      { name: 'ratingsVisible', label: 'These ratings are shown on the page', type: 'checkbox', defaultValue: false, access: w },
      { name: 'ratingSource', label: 'Where the ratings come from', type: 'text', maxLength: 200, access: w, admin: { description: 'Editorial note, e.g. “Customer reviews collected on this page”.' } },
      { name: 'ratingStatus', type: 'ui', admin: { components: { Field: '/components/admin/seo/RatingStatus#RatingStatus' } } },
    ],
  }
}

/** afterChange hook: records indexing changes (index/follow/canonical/sitemap) in the audit log. */
export function auditIndexingChange(collection: 'pages' | 'posts') {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async ({ doc, previousDoc, req, operation }: any) => {
    if (operation !== 'update' || req.context?.seedPages) return doc
    const keys = ['robotsIndex', 'robotsFollow', 'canonicalUrl', 'inSitemap', 'noindex']
    const before = previousDoc?.seo ?? {}
    const after = doc?.seo ?? {}
    const changed = keys.filter((k) => (before[k] ?? null) !== (after[k] ?? null))
    if (!changed.length) return doc
    const { audit } = await import('../auth/audit')
    await audit({
      event: 'seo.indexing_changed',
      outcome: 'success',
      actorId: req.user?.id ?? null,
      details: { collection, id: Number(doc.id), status: String(doc._status ?? ''), changed: changed.join(','), from: JSON.stringify(Object.fromEntries(changed.map((k) => [k, before[k] ?? null]))), to: JSON.stringify(Object.fromEntries(changed.map((k) => [k, after[k] ?? null]))) },
    })
    return doc
  }
}
