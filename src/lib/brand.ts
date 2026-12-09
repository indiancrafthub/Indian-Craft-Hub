import { cache } from 'react'

import type { Media } from '@/payload-types'

import { isPalette, type Palette, themeCss } from './palette'

export type Brand = {
  /** Business name. Empty until it is set at registration or in Site Settings: nothing is shown before that. */
  name: string
  tagline: string
  logoUrl: string | null
  /** Palette in use (logo colours or null for the default colours). */
  palette: Palette | null
  /** CSS that applies the palette, or '' for the default colours. */
  css: string
}

const EMPTY: Brand = { name: '', tagline: '', logoUrl: null, palette: null, css: '' }

async function load(): Promise<Brand> {
  try {
    const { getPayloadClient } = await import('./payload')
    const payload = await getPayloadClient()
    const s = await payload.findGlobal({ slug: 'site-settings', depth: 1 })
    const logo = s.logo && typeof s.logo === 'object' ? (s.logo as Media) : null
    const logoUrl = logo ? (logo.sizes?.logo?.url ?? logo.url ?? null) : null
    const palette = s.colorMode !== 'default' && logo && isPalette(logo.palette) ? logo.palette : null
    return { name: s.siteName?.trim() ?? '', tagline: s.tagline?.trim() ?? '', logoUrl, palette, css: themeCss(palette) }
  } catch {
    return EMPTY
  }
}

/** Business name, logo and colours for the current request. */
export const getBrand = cache(load)

/** Business name for emails, authenticator apps and passkeys (not cached: called outside React). */
export async function brandName(): Promise<string> {
  return (await load()).name
}
