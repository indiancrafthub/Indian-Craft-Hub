import { getBrand } from '@/lib/brand'
import { DEFAULT_PALETTE } from '@/lib/palette'

/**
 * Browser-tab icon for the admin, Studio and sign-in screens: the Site icon from Site Settings
 * (else the logo), or a generated monogram in the brand colours when neither is uploaded.
 */
export async function GET(req: Request) {
  const brand = await getBrand()
  const headers = { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400', 'X-Content-Type-Options': 'nosniff' }
  if (brand.iconUrl) {
    // Only same-origin media paths: never redirect to an address taken from elsewhere.
    const target = new URL(brand.iconUrl, req.url)
    if (target.origin === new URL(req.url).origin && target.pathname.startsWith('/api/media/')) return Response.redirect(target, 302)
  }
  const p = brand.palette ?? DEFAULT_PALETTE
  const hex = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#ea580c')
  const letter = (brand.name.trim()[0] ?? 'A').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '') || 'A'
  const esc = letter.replace(/[<>&'"]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hex(p.primary)}"/><stop offset="1" stop-color="${hex(p.secondary)}"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><text x="32" y="44" text-anchor="middle" font-family="system-ui,sans-serif" font-size="34" font-weight="700" fill="#fff">${esc}</text></svg>`
  return new Response(svg, { headers: { ...headers, 'Content-Type': 'image/svg+xml', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } })
}
