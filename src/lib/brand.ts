import { cache } from 'react'

import type { Media } from '@/payload-types'

import { isPalette, type Palette, themeCss } from './palette'

export type Brand = {
  /** Business name. Empty until it is set at registration or in Site Settings: nothing is shown before that. */
  name: string
  tagline: string
  logoUrl: string | null
  /** Intrinsic logo size, so the header reserves its space before the image loads (no layout shift). */
  logoWidth: number | null
  logoHeight: number | null
  /** Display heights in px chosen in Site Settings → Logo & colours. */
  logoSize: { website: number; admin: number; signIn: number }
  /** Browser-tab icon: the site icon, else the logo. */
  iconUrl: string | null
  language: string
  timezone: string
  dateFormat: string
  adminEmail: string
  defaultRole: string
  /** Palette in use (logo colours or null for the default colours). */
  palette: Palette | null
  /** CSS that applies the palette, or '' for the default colours. */
  css: string
}

const EMPTY: Brand = { name: '', tagline: '', logoUrl: null, logoWidth: null, logoHeight: null, logoSize: { website: 40, admin: 48, signIn: 44 }, iconUrl: null, language: 'en-IN', timezone: 'Asia/Kolkata', dateFormat: 'long-in', adminEmail: '', defaultRole: 'author', palette: null, css: '' }

/** A whole number of pixels between 24 and max (the stored value is validated too; this guards old rows). */
const px = (v: unknown, fallback: number, max: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(24, n)) : fallback
}

async function load(): Promise<Brand> {
  try {
    const { getPayloadClient } = await import('./payload')
    const payload = await getPayloadClient()
    const s = await payload.findGlobal({ slug: 'site-settings', depth: 1 })
    const logo = s.logo && typeof s.logo === 'object' ? (s.logo as Media) : null
    const logoUrl = logo ? (logo.sizes?.logo?.url ?? logo.url ?? null) : null
    const icon = s.siteIcon && typeof s.siteIcon === 'object' ? (s.siteIcon as Media) : null
    const iconUrl = icon ? (icon.sizes?.logo?.url ?? icon.url ?? null) : logoUrl
    const palette = s.colorMode !== 'default' && logo && isPalette(logo.palette) ? logo.palette : null
    return {
      name: s.siteName?.trim() ?? '',
      tagline: s.tagline?.trim() ?? '',
      logoUrl,
      logoWidth: logo ? ((logo.sizes?.logo?.url ? logo.sizes.logo.width : logo.width) ?? null) : null,
      logoHeight: logo ? ((logo.sizes?.logo?.url ? logo.sizes.logo.height : logo.height) ?? null) : null,
      logoSize: {
        website: px(s.logoHeightWebsite, 40, 96),
        admin: px(s.logoHeightAdmin, 48, 96),
        signIn: px(s.logoHeightSignIn, 44, 120),
      },
      iconUrl,
      language: s.language || 'en-IN',
      timezone: s.timezone || 'Asia/Kolkata',
      dateFormat: s.dateFormat || 'long-in',
      adminEmail: s.adminEmail || '',
      defaultRole: s.defaultRole || 'author',
      palette,
      css: themeCss(palette),
    }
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

/** Business name and reply-to address for outgoing email. */
export async function mailBrand(): Promise<{ name: string; replyTo: string }> {
  const b = await load()
  return { name: b.name, replyTo: b.adminEmail }
}
