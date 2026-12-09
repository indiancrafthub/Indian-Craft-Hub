import type { Payload } from 'payload'

import type { PageSchemaFields, PageSeo } from './seo'

type Thumb = { id: number; url?: string | null; alt?: string | null; width?: number | null; height?: number | null; sizes?: { hero?: unknown; card?: unknown } }
const idOf = (v: unknown) => (v && typeof v === 'object' ? Number((v as { id?: number }).id) : Number(v))

/** Replace media ids in an seo group with small media objects for the editor (one query). */
export async function hydrateSeoMedia(payload: Payload, raw: Record<string, unknown> | null | undefined): Promise<PageSeo> {
  const seo = { ...(raw ?? {}) } as Record<string, unknown>
  const rows = Array.isArray(seo.ogImages) ? (seo.ogImages as { id?: string; image?: unknown; alt?: string }[]) : []
  const ids = [seo.ogImage, seo.twitterImage, ...rows.map((r) => r.image)].map(idOf).filter((n) => Number.isFinite(n) && n > 0)
  const found = ids.length ? (await payload.find({ collection: 'media', where: { id: { in: [...new Set(ids)] } }, depth: 0, limit: ids.length, overrideAccess: true })).docs : []
  const byId = new Map<number, Thumb>(found.map((m) => [m.id, { id: m.id, url: m.url, alt: m.alt, width: m.width, height: m.height, sizes: { hero: m.sizes?.hero ?? null, card: m.sizes?.card ?? null } }]))
  const one = (v: unknown) => (Number.isFinite(idOf(v)) ? (byId.get(idOf(v)) ?? null) : null)
  return {
    ...(seo as PageSeo),
    secondaryPhrases: (seo.secondaryPhrases as string[] | null) ?? [],
    keywords: (seo.keywords as string[] | null) ?? [],
    ogImage: one(seo.ogImage),
    twitterImage: one(seo.twitterImage),
    ogImages: rows.map((r) => ({ id: r.id ?? null, image: one(r.image), alt: r.alt ?? null })).filter((r) => r.image),
  }
}

export const schemaFields = (raw: unknown): PageSchemaFields => ({ ...((raw as PageSchemaFields) ?? {}) })
