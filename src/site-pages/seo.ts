/**
 * Shared SEO helpers for pages: the title tag, fallbacks and length guidance. Used by the live
 * page metadata, the snippet preview and the analysis, so all three agree.
 */
export type PageSeo = {
  metaTitle?: string | null
  metaDescription?: string | null
  focusPhrase?: string | null
  secondaryPhrases?: string[] | null
  pillar?: boolean | null
  ogTitle?: string | null
  ogDescription?: string | null
  ogImage?: unknown
  canonicalUrl?: string | null
  robotsIndex?: 'inherit' | 'index' | 'noindex' | null
  robotsFollow?: 'inherit' | 'follow' | 'nofollow' | null
  breadcrumbTitle?: string | null
  inSitemap?: boolean | null
  keywords?: string[] | null
  ogType?: '' | 'website' | 'article' | null
  ogSiteName?: string | null
  ogImages?: { id?: string | null; image: unknown; alt?: string | null }[] | null
  twitterCard?: '' | 'summary' | 'summary_large_image' | null
  twitterTitle?: string | null
  twitterDescription?: string | null
  twitterImage?: unknown
  twitterImageAlt?: string | null
}

export type PageSchemaFields = {
  type?: string | null
  name?: string | null
  itemType?: string | null
  ratingValue?: number | null
  bestRating?: number | null
  worstRating?: number | null
  ratingCount?: number | null
  reviewCount?: number | null
  ratingsVisible?: boolean | null
  ratingSource?: string | null
}

export const TITLE_SEPARATOR = ' | '

/** The full <title>: the SEO title (or page title) plus the site name, except on Home. */
export function composeTitle(opts: { role?: string | null; title: string; metaTitle?: string | null; siteName?: string | null; tagline?: string | null }) {
  const base = (opts.metaTitle || '').trim()
  const site = (opts.siteName || '').trim()
  if (opts.role === 'home') return base || [site, opts.tagline].filter(Boolean).join(': ') || opts.title
  const t = base || opts.title
  if (!site || t.toLowerCase().includes(site.toLowerCase())) return t
  return `${t}${TITLE_SEPARATOR}${site}`
}

export const describe = (seo: PageSeo | null | undefined, fallback?: string | null) => (seo?.metaDescription || fallback || '').trim()

export const LIMITS = {
  title: { min: 30, max: 60, px: 580 },
  description: { min: 120, max: 160, pxDesktop: 920, pxMobile: 680 },
}

/** Rough pixel width in Google's results font (Arial ~ 20px for titles, 14px for descriptions). */
export function approxPx(text: string, fontPx: number) {
  let units = 0
  for (const ch of text) {
    if ('il.,:;|!\'`'.includes(ch)) units += 0.28
    else if ('fjrtI()[]{} -'.includes(ch)) units += 0.36
    else if ('mwMW'.includes(ch)) units += 0.85
    else if (ch >= 'A' && ch <= 'Z') units += 0.66
    else units += 0.52
  }
  return Math.round(units * fontPx)
}

export const lengthState = (len: number, min: number, max: number): 'short' | 'good' | 'long' | 'empty' =>
  len === 0 ? 'empty' : len < min ? 'short' : len > max ? 'long' : 'good'

const STOP = new Set('a an and are as at be by for from has have in into is it its of on or our the their this to was we with you your'.split(' '))

export const normalise = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export const significantWords = (s: string) => normalise(s).split(' ').filter((w) => w && !STOP.has(w))

/** "exact" when the phrase appears as written; "words" when all its key words appear; else false. */
export function phraseMatch(text: string, phrase: string): 'exact' | 'words' | false {
  const t = ` ${normalise(text)} `
  const p = normalise(phrase)
  if (!p) return false
  if (t.includes(` ${p} `)) return 'exact'
  const words = significantWords(phrase)
  return words.length > 0 && words.every((w) => t.includes(` ${w} `) || t.includes(` ${w}s `)) ? 'words' : false
}

export const countPhrase = (text: string, phrase: string) => {
  const p = normalise(phrase)
  if (!p) return 0
  return ` ${normalise(text)} `.split(` ${p} `).length - 1
}
