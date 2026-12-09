/**
 * Server-side metadata resolution for Pages and Posts. One function produces both the Next.js
 * Metadata (rendered once in <head>) and an explained view for the editor's rendered-metadata
 * preview, so what editors see is exactly what is served.
 */
import type { Metadata } from 'next'

import { getPayloadClient, getSiteSettings, NOINDEX, SERVER_URL } from '@/lib/payload'
import type { Media } from '@/payload-types'

import { effectiveRobots, type EffectiveRobots } from './robots'
import { type MediaLike, resolveSocial, type ResolvedSocial } from './social'

export const ENV_NOINDEX_REASON = process.env.ROBOTS_NOINDEX === 'true' ? 'ROBOTS_NOINDEX is set for this environment' : 'local or staging host'

export type ResolveInput = {
  kind: 'page' | 'post'
  title: string
  /** Full <title>, already composed with the site name. */
  composedTitle: string
  path: string
  seo: Record<string, unknown> | null | undefined
  excerpt?: string | null
  contentImage?: Media | MediaLike | null
}

export type ResolvedMeta = { social: ResolvedSocial; robots: EffectiveRobots }

const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as { id?: unknown }).id : v)

/** Load any media referenced by id in the seo group (depth-0 docs, Studio drafts). */
async function loadMedia(seo: Record<string, unknown>, extra: unknown[]) {
  const ids = new Set<number>()
  const add = (v: unknown) => {
    if (v && typeof v === 'object' && (v as MediaLike).url) return
    const id = Number(idOf(v))
    if (Number.isFinite(id) && id > 0) ids.add(id)
  }
  add(seo.ogImage)
  add(seo.twitterImage)
  if (Array.isArray(seo.ogImages)) for (const r of seo.ogImages as { image?: unknown }[]) add(r?.image)
  for (const e of extra) add(e)
  if (!ids.size) return {}
  const payload = await getPayloadClient()
  const { docs } = await payload.find({ collection: 'media', where: { id: { in: [...ids] } }, depth: 0, limit: ids.size, overrideAccess: true })
  return Object.fromEntries(docs.map((d) => [String(d.id), d as MediaLike]))
}

export async function resolveMeta(i: ResolveInput): Promise<ResolvedMeta> {
  const payload = await getPayloadClient()
  const [settings, seoSettings] = await Promise.all([getSiteSettings(), payload.findGlobal({ slug: 'seo-settings', depth: 1, overrideAccess: true })])
  const seo = (i.seo ?? {}) as Record<string, unknown>
  const defaults = (seoSettings as { defaults?: Record<string, unknown> }).defaults ?? {}
  const media = await loadMedia(seo, [])
  const social = resolveSocial({
    kind: i.kind,
    title: i.title,
    composedTitle: i.composedTitle,
    path: i.path,
    origin: SERVER_URL,
    seo,
    excerpt: i.excerpt,
    siteName: settings.siteName ?? '',
    siteDescription: settings.defaultMetaDescription,
    siteTwitterCard: (defaults.twitterCard as string) ?? null,
    siteTwitterHandle: (defaults.twitterSite as string) ?? null,
    media,
    contentImage: (i.contentImage as MediaLike) ?? null,
    defaultShareImage: (defaults.shareImage && typeof defaults.shareImage === 'object' ? defaults.shareImage : null) as MediaLike | null,
  })
  const robots = effectiveRobots({
    index: seo.robotsIndex as string,
    follow: seo.robotsFollow as string,
    legacyNoindex: seo.noindex as boolean,
    siteIndex: defaults.indexing as string,
    siteFollow: defaults.following as string,
    envNoindex: NOINDEX,
    envReason: ENV_NOINDEX_REASON,
    path: i.path,
  })
  return { social, robots }
}

export function toNextMetadata(r: ResolvedMeta, extra: { publishedTime?: string | null; modifiedTime?: string | null; verification?: string | null; bing?: string | null } = {}): Metadata {
  const s = r.social
  const article = s.og.type.value === 'article'
  return {
    title: { absolute: s.title.value },
    description: s.description.value || undefined,
    keywords: s.keywords.length ? s.keywords : undefined,
    alternates: { canonical: s.canonical.value },
    robots: { index: r.robots.index, follow: r.robots.follow },
    openGraph: {
      type: s.og.type.value,
      url: s.og.url,
      siteName: s.og.siteName.value || undefined,
      title: s.og.title.value,
      description: s.og.description.value || undefined,
      images: s.og.images.value.length ? s.og.images.value.map((im) => ({ url: im.url, width: im.width, height: im.height, alt: im.alt || undefined })) : undefined,
      ...(article ? { publishedTime: extra.publishedTime ?? undefined, modifiedTime: extra.modifiedTime ?? undefined } : {}),
    },
    twitter: {
      card: s.twitter.card.value,
      title: s.twitter.title.value,
      description: s.twitter.description.value || undefined,
      images: s.twitter.image.value ? [{ url: s.twitter.image.value.url, alt: s.twitter.image.value.alt || undefined }] : undefined,
      site: s.twitter.site ?? undefined,
    },
    ...(extra.verification || extra.bing ? { verification: { ...(extra.verification ? { google: extra.verification } : {}), ...(extra.bing ? { other: { 'msvalidate.01': extra.bing } } : {}) } } : {}),
  }
}

/** Tags exactly as they will appear in <head>, for the editor preview. */
export function renderedTags(r: ResolvedMeta): { tag: string; source: string }[] {
  const s = r.social
  const t: { tag: string; source: string }[] = []
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  const meta = (attr: string, key: string, value: string | undefined | null, source: string) => value && t.push({ tag: `<meta ${attr}="${key}" content="${esc(value)}">`, source })
  t.push({ tag: `<title>${esc(s.title.value)}</title>`, source: s.title.source })
  meta('name', 'description', s.description.value, s.description.source)
  if (s.keywords.length) meta('name', 'keywords', s.keywords.join(', '), 'Keywords')
  t.push({ tag: `<meta name="robots" content="${r.robots.index ? 'index' : 'noindex'}, ${r.robots.follow ? 'follow' : 'nofollow'}">`, source: `${r.robots.indexReason}; ${r.robots.followReason}` })
  t.push({ tag: `<link rel="canonical" href="${esc(s.canonical.value)}">`, source: s.canonical.source })
  meta('property', 'og:title', s.og.title.value, s.og.title.source)
  meta('property', 'og:description', s.og.description.value, s.og.description.source)
  meta('property', 'og:url', s.og.url, s.canonical.source)
  meta('property', 'og:site_name', s.og.siteName.value, s.og.siteName.source)
  meta('property', 'og:type', s.og.type.value, s.og.type.source)
  for (const im of s.og.images.value) {
    meta('property', 'og:image', im.url, s.og.images.source)
    if (im.width) meta('property', 'og:image:width', String(im.width), s.og.images.source)
    if (im.height) meta('property', 'og:image:height', String(im.height), s.og.images.source)
    meta('property', 'og:image:alt', im.alt, s.og.images.source)
  }
  meta('name', 'twitter:card', s.twitter.card.value, s.twitter.card.source)
  meta('name', 'twitter:site', s.twitter.site, 'Site Twitter/X handle')
  meta('name', 'twitter:title', s.twitter.title.value, s.twitter.title.source)
  meta('name', 'twitter:description', s.twitter.description.value, s.twitter.description.source)
  if (s.twitter.image.value) {
    meta('name', 'twitter:image', s.twitter.image.value.url, s.twitter.image.source)
    meta('name', 'twitter:image:alt', s.twitter.image.value.alt, s.twitter.image.source)
  }
  return t
}
