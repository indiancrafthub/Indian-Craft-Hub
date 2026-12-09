/**
 * JSON-LD for pages, built only from content that is visible on the page. Entities share stable
 * @ids (#website, #organization) so pages refer to one WebSite/Organization instead of repeating
 * or contradicting them. WebSite and Organization are emitted on Home only.
 */
export type Crumb = { name: string; href: string }

export type SchemaInput = {
  role: string
  title: string
  path: string
  description?: string
  siteName: string
  origin: string
  logoUrl?: string | null
  imageUrl?: string | null
  breadcrumbs: Crumb[] | null
  faq: { question: string; answer: string }[]
  dateModified?: string | null
  language?: string
  /** Editor override of the page entity type (empty = by page role). */
  schemaType?: string | null
  /** Optional reviewed item with ratings (emitted only when eligible). */
  rating?: RatingInput | null
}

export type RatingInput = {
  itemType?: string | null
  name?: string | null
  ratingValue?: number | null
  bestRating?: number | null
  worstRating?: number | null
  ratingCount?: number | null
  reviewCount?: number | null
  ratingsVisible?: boolean | null
}

/** Item types Google documents as eligible for review snippets (not Organization/LocalBusiness: self-serving). */
export const RATING_ELIGIBLE = new Set(['Product', 'Course', 'Book', 'Event', 'Recipe', 'SoftwareApplication'])
const GENERIC_ROLES = new Set(['home', 'about', 'contact', 'blog'])

export type RatingDecision = { emit: boolean; reasons: string[]; errors: string[]; markup: Record<string, unknown> | null }

/**
 * Decide whether aggregateRating may be emitted. Ratings are never attached to a generic page,
 * never invented and never defaulted to zero; every reason is reported to the editor.
 */
export function ratingDecision(r: RatingInput | null | undefined, ctx: { role: string; pageTitle: string; itemId: string }): RatingDecision {
  const reasons: string[] = []
  const errors: string[] = []
  const has = (v: unknown) => v !== null && v !== undefined && v !== ('' as unknown)
  const anyRating = r && (has(r.ratingValue) || has(r.ratingCount) || has(r.reviewCount))
  if (!r || (!r.itemType && !anyRating)) return { emit: false, reasons: ['No rating entered: ratings are optional and this page saves fine without them.'], errors, markup: null }
  if (!r.itemType) {
    reasons.push(GENERIC_ROLES.has(ctx.role) ? `Omitted: a ${ctx.role === 'home' ? 'Home' : ctx.role === 'about' ? 'About' : ctx.role === 'contact' ? 'Contact' : 'Blog'} page is not a reviewed item. Choose a reviewed item type only if this page is about one specific product, course, book, event, recipe or app.` : 'Omitted: choose the reviewed item type (Product, Course, Book, Event, Recipe or Software application).')
    return { emit: false, reasons, errors, markup: null }
  }
  if (!RATING_ELIGIBLE.has(r.itemType)) errors.push(`"${r.itemType}" is not eligible for rating markup.`)
  const best = has(r.bestRating) ? Number(r.bestRating) : 5
  const worst = has(r.worstRating) ? Number(r.worstRating) : 1
  if (!(best > worst)) errors.push('Best rating must be higher than worst rating.')
  if (!has(r.ratingValue)) errors.push('RatingValue is missing.')
  else if (!(Number(r.ratingValue) >= worst && Number(r.ratingValue) <= best)) errors.push(`RatingValue ${r.ratingValue} is outside the ${worst}–${best} scale.`)
  const countOk = (v: unknown) => has(v) && Number.isInteger(Number(v)) && Number(v) >= 0
  if (has(r.ratingCount) && !countOk(r.ratingCount)) errors.push('RatingCount must be a whole number of 0 or more.')
  if (has(r.reviewCount) && !countOk(r.reviewCount)) errors.push('ReviewCount must be a whole number of 0 or more.')
  const counts = [r.ratingCount, r.reviewCount].filter((v) => countOk(v)).map(Number)
  if (!counts.length) errors.push('Enter RatingCount or ReviewCount (missing counts are never treated as 0).')
  else if (Math.max(...counts) < 1) errors.push('A rating needs at least one rating or review.')
  if (!r.ratingsVisible) errors.push('Tick “These ratings are shown on the page”: rating markup must describe ratings visitors can see.')
  if (errors.length) return { emit: false, reasons: ['Omitted until the problems below are fixed.'], errors, markup: null }
  const agg: Record<string, unknown> = { '@type': 'AggregateRating', ratingValue: Number(r.ratingValue), bestRating: best, worstRating: worst }
  if (countOk(r.ratingCount)) agg.ratingCount = Number(r.ratingCount)
  if (countOk(r.reviewCount)) agg.reviewCount = Number(r.reviewCount)
  reasons.push(`Included: aggregateRating on the ${r.itemType} "${r.name || ctx.pageTitle}" (eligible type, valid scale, counts given, ratings visible on the page).`)
  return { emit: true, reasons, errors, markup: { '@type': r.itemType, '@id': ctx.itemId, name: r.name || ctx.pageTitle, aggregateRating: agg } }
}

const TYPE_BY_ROLE: Record<string, string> = { home: 'WebPage', about: 'AboutPage', contact: 'ContactPage', blog: 'CollectionPage', standard: 'WebPage' }

export function buildPageSchema(i: SchemaInput) {
  const abs = (p: string) => (/^https?:\/\//.test(p) ? p : `${i.origin}${p.startsWith('/') ? p : `/${p}`}`)
  const url = abs(i.path)
  const websiteId = `${i.origin}/#website`
  const orgId = `${i.origin}/#organization`
  const graph: Record<string, unknown>[] = []
  const problems: string[] = []

  if (i.role === 'home') {
    graph.push({ '@type': 'WebSite', '@id': websiteId, url: `${i.origin}/`, name: i.siteName || undefined, inLanguage: i.language, publisher: { '@id': orgId } })
    graph.push({ '@type': 'Organization', '@id': orgId, name: i.siteName || undefined, url: `${i.origin}/`, logo: i.logoUrl ? abs(i.logoUrl) : undefined })
  }

  const page: Record<string, unknown> = {
    '@type': (i.schemaType && i.schemaType !== 'FAQPage' ? i.schemaType : null) ?? TYPE_BY_ROLE[i.role] ?? 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: i.title,
    description: i.description || undefined,
    isPartOf: { '@id': websiteId },
    inLanguage: i.language,
    dateModified: i.dateModified || undefined,
    primaryImageOfPage: i.imageUrl ? { '@type': 'ImageObject', url: abs(i.imageUrl) } : undefined,
  }
  if (i.role === 'home') page.about = { '@id': orgId }
  graph.push(page)

  const rating = ratingDecision(i.rating, { role: i.role, pageTitle: i.title, itemId: `${url}#item` })
  if (rating.markup) {
    graph.push(rating.markup)
    page.mainEntity = { '@id': `${url}#item` }
  }

  if (i.breadcrumbs && i.breadcrumbs.length > 1) {
    page.breadcrumb = { '@id': `${url}#breadcrumb` }
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: i.breadcrumbs.map((c, idx) => ({ '@type': 'ListItem', position: idx + 1, name: c.name, item: abs(c.href) })),
    })
  }

  const faq = i.faq.filter((f) => f.question.trim() && f.answer.trim())
  if (faq.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
    })
  }

  // Validation: every node needs a type and id; names and URLs must be present.
  const ids = new Set<string>()
  for (const n of graph) {
    const id = String(n['@id'])
    if (ids.has(id)) problems.push(`Duplicate entity ${id}`)
    ids.add(id)
  }
  if (!i.title) problems.push('The page has no title, so the page entity has no name.')
  if (i.role === 'home' && !i.siteName) problems.push('Set the site title in Settings so WebSite and Organization have a name.')

  const json = { '@context': 'https://schema.org', '@graph': JSON.parse(JSON.stringify(graph)) }
  return { json, types: graph.map((n) => String(n['@type'])), problems, rating }
}

/** Safe to drop into <script type="application/ld+json">. */
export const jsonLdString = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c')
