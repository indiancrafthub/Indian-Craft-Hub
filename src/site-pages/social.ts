/**
 * Resolved metadata for a page or post: explicit overrides first, then inherited defaults, with the
 * source of every value so the editor can show "inherited from …". Pure (no I/O).
 */
export type MediaLike = { id?: number | string; url?: string | null; alt?: string | null; width?: number | null; height?: number | null; sizes?: { hero?: { url?: string | null; width?: number | null; height?: number | null } | null } | null }
export type Resolved<T> = { value: T; source: string; explicit: boolean }

export type SocialInput = {
  kind: 'page' | 'post'
  title: string
  path: string
  origin: string
  /** Page/post seo group as stored (ids may be populated media). */
  seo: Record<string, unknown> | null | undefined
  excerpt?: string | null
  siteName: string
  siteDescription?: string | null
  siteTwitterCard?: string | null
  siteTwitterHandle?: string | null
  /** Resolved media for any image references (by id). */
  media: Record<string, MediaLike>
  /** First image on the page or the post cover (fallback). */
  contentImage?: MediaLike | null
  defaultShareImage?: MediaLike | null
  composedTitle: string
}

export type ResolvedSocial = {
  title: Resolved<string>
  description: Resolved<string>
  canonical: Resolved<string>
  keywords: string[]
  og: {
    title: Resolved<string>
    description: Resolved<string>
    url: string
    siteName: Resolved<string>
    type: Resolved<'website' | 'article'>
    images: Resolved<{ url: string; width?: number; height?: number; alt: string }[]>
  }
  twitter: {
    card: Resolved<'summary' | 'summary_large_image'>
    title: Resolved<string>
    description: Resolved<string>
    image: Resolved<{ url: string; alt: string } | null>
    site: string | null
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as { id?: unknown }).id : v)

export function absolute(origin: string, url: string) {
  if (/^https?:\/\//.test(url)) return url
  return `${origin}${url.startsWith('/') ? url : `/${url}`}`
}

function media(input: SocialInput, ref: unknown): MediaLike | null {
  if (!ref) return null
  if (typeof ref === 'object' && (ref as MediaLike).url) return ref as MediaLike
  return input.media[String(idOf(ref))] ?? null
}

const pick = <T>(...cands: [T | null | undefined | '', string, boolean][]): Resolved<T> => {
  for (const [v, source, explicit] of cands) if (v !== null && v !== undefined && v !== '') return { value: v as T, source, explicit }
  const last = cands[cands.length - 1]
  return { value: (last[0] ?? '') as T, source: last[1], explicit: false }
}

export function resolveSocial(input: SocialInput): ResolvedSocial {
  const seo = input.seo ?? {}
  const o = input.origin
  const metaTitle = str(seo.metaTitle)
  const metaDesc = str(seo.metaDescription)
  const title = pick<string>([metaTitle ? input.composedTitle : '', 'SEO title', true], [input.composedTitle, input.kind === 'post' ? 'Post title' : 'Page title', false])
  const description = pick<string>([metaDesc, 'Meta description', true], [str(input.excerpt), 'Excerpt', false], [str(input.siteDescription), 'Site default description', false])
  const canonicalRaw = str(seo.canonicalUrl)
  const canonical = pick<string>([canonicalRaw ? absolute(o, canonicalRaw) : '', 'Canonical override', true], [absolute(o, input.path), 'This URL', false])

  const listImages = Array.isArray(seo.ogImages)
    ? (seo.ogImages as { image?: unknown; alt?: string }[])
        .map((row) => {
          const m = media(input, row.image)
          if (!m?.url) return null
          const big = m.sizes?.hero?.url ? m.sizes.hero : null
          return { url: absolute(o, big?.url ?? m.url), width: (big?.width ?? m.width) || undefined, height: (big?.height ?? m.height) || undefined, alt: str(row.alt) || str(m.alt) }
        })
        .filter(Boolean)
    : []
  const toImg = (m: MediaLike | null) => (m?.url ? [{ url: absolute(o, m.sizes?.hero?.url ?? m.url), width: (m.sizes?.hero?.width ?? m.width) || undefined, height: (m.sizes?.hero?.height ?? m.height) || undefined, alt: str(m.alt) }] : null)
  const images = pick<{ url: string; width?: number; height?: number; alt: string }[]>(
    [listImages.length ? (listImages as { url: string; alt: string }[]) : null, 'Open Graph images', true],
    [toImg(media(input, seo.ogImage)), 'Social image (legacy)', true],
    [toImg(input.contentImage ?? null), input.kind === 'post' ? 'Cover image' : 'First image on the page', false],
    [toImg(input.defaultShareImage ?? null), 'Default share image (SEO settings)', false],
    [[], 'No image', false],
  )
  const ogTitle = pick<string>([str(seo.ogTitle), 'Open Graph title', true], [metaTitle, 'SEO title', false], [input.title, input.kind === 'post' ? 'Post title' : 'Page title', false])
  const ogDesc = pick<string>([str(seo.ogDescription), 'Open Graph description', true], [description.value, `${description.source}`, false])
  const ogType = pick<'website' | 'article'>([str(seo.ogType) as 'website' | 'article' | '', 'Open Graph type', true], [input.kind === 'post' ? 'article' : 'website', 'Content type', false])
  const ogSite = pick<string>([str(seo.ogSiteName), 'Open Graph site name', true], [input.siteName, 'Site title (Settings)', false])

  const twImg = media(input, seo.twitterImage)
  const twitterImage = pick<{ url: string; alt: string } | null>(
    [twImg?.url ? { url: absolute(o, twImg.sizes?.hero?.url ?? twImg.url), alt: str(seo.twitterImageAlt) || str(twImg.alt) } : null, 'Twitter/X image', true],
    [images.value[0] ? { url: images.value[0].url, alt: str(seo.twitterImageAlt) || images.value[0].alt } : null, `Open Graph (${images.source})`, false],
    [null, 'No image', false],
  )
  const card = pick<'summary' | 'summary_large_image'>(
    [str(seo.twitterCard) as 'summary' | 'summary_large_image' | '', 'Twitter/X card', true],
    [twitterImage.value ? ((str(input.siteTwitterCard) || 'summary_large_image') as 'summary' | 'summary_large_image') : null, 'Site default card', false],
    ['summary', 'No image → summary', false],
  )
  return {
    title,
    description,
    canonical,
    keywords: Array.isArray(seo.keywords) ? (seo.keywords as string[]).map(str).filter(Boolean) : [],
    og: { title: ogTitle, description: ogDesc, url: canonical.value, siteName: ogSite, type: ogType, images },
    twitter: {
      card,
      title: pick<string>([str(seo.twitterTitle), 'Twitter/X title', true], [ogTitle.value, `Open Graph (${ogTitle.source})`, false]),
      description: pick<string>([str(seo.twitterDescription), 'Twitter/X description', true], [ogDesc.value, `Open Graph (${ogDesc.source})`, false]),
      image: twitterImage,
      site: str(input.siteTwitterHandle) ? `@${str(input.siteTwitterHandle).replace(/^@/, '')}` : null,
    },
  }
}

/** The fields each "Reset group" button clears (never deletes the Media asset itself). */
export const SOCIAL_GROUPS = {
  metadata: ['metaTitle', 'metaDescription', 'keywords', 'canonicalUrl'],
  openGraph: ['ogTitle', 'ogDescription', 'ogType', 'ogSiteName', 'ogImages', 'ogImage'],
  twitter: ['twitterCard', 'twitterTitle', 'twitterDescription', 'twitterImage', 'twitterImageAlt'],
} as const
