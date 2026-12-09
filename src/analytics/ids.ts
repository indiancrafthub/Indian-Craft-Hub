/**
 * Provider ID formats and the snippet parser. Pasted code is treated as plain text: it is only
 * scanned with regular expressions, never inserted into a page or evaluated.
 */
export const ID_RULES = {
  ga4: { re: /^G-[A-Z0-9]{4,12}$/, label: 'GA4 Measurement ID', example: 'G-ABC123XYZ9' },
  ga4Property: { re: /^\d{6,12}$/, label: 'GA4 Property ID', example: '412345678' },
  gtm: { re: /^GTM-[A-Z0-9]{4,10}$/, label: 'GTM container ID', example: 'GTM-ABCD123' },
  metaPixel: { re: /^\d{10,20}$/, label: 'Meta Pixel ID', example: '1234567890123456' },
  googleVerification: { re: /^[\w-]{10,100}$/, label: 'Google site verification token', example: 'aBcD…' },
  bingVerification: { re: /^[A-F0-9]{32}$/i, label: 'Bing site verification (msvalidate.01)', example: '0123456789ABCDEF0123456789ABCDEF' },
} as const

export type IdKind = keyof typeof ID_RULES

export function validateId(kind: IdKind, value: unknown): true | string {
  if (value === null || value === undefined || value === '') return true
  const v = String(value).trim()
  const rule = ID_RULES[kind]
  if (kind === 'ga4' && /^UA-/.test(v)) return 'That is a Universal Analytics ID (UA-…), which Google retired. Use the GA4 Measurement ID that starts with G-.'
  if (kind === 'ga4' && /^GTM-/.test(v)) return 'That is a Tag Manager container ID. Put it in the Google Tag Manager field instead.'
  if (kind === 'gtm' && /^G-/.test(v)) return 'That is a GA4 Measurement ID. Put it in the GA4 field instead.'
  if (kind === 'ga4Property' && /^G-/.test(v)) return 'The Property ID is the number in GA4 Admin → Property details (not the G- Measurement ID).'
  return rule.re.test(v) || `${rule.label} should look like ${rule.example}.`
}

export type Detected = { provider: 'ga4' | 'gtm' | 'metaPixel' | 'googleVerification' | 'bingVerification'; id: string; label: string; note?: string }

/** Find provider IDs in a pasted snippet. Returns each distinct ID once; never executes anything. */
export function parseSnippet(text: string): { detected: Detected[]; warnings: string[] } {
  const src = String(text ?? '').slice(0, 20_000)
  const detected: Detected[] = []
  const warnings: string[] = []
  const add = (d: Detected) => {
    if (!detected.some((x) => x.provider === d.provider && x.id === d.id)) detected.push(d)
  }
  for (const m of src.matchAll(/\bGTM-[A-Z0-9]{4,10}\b/g)) add({ provider: 'gtm', id: m[0], label: 'Google Tag Manager container' })
  for (const m of src.matchAll(/\bG-[A-Z0-9]{4,12}\b/g)) add({ provider: 'ga4', id: m[0], label: 'GA4 Measurement ID' })
  for (const m of src.matchAll(/fbq\(\s*['"]init['"]\s*,\s*['"](\d{10,20})['"]/g)) add({ provider: 'metaPixel', id: m[1], label: 'Meta Pixel' })
  for (const m of src.matchAll(/facebook\.com\/tr\?id=(\d{10,20})/g)) add({ provider: 'metaPixel', id: m[1], label: 'Meta Pixel' })
  for (const m of src.matchAll(/name=["']google-site-verification["']\s+content=["']([\w-]{10,100})["']/g)) add({ provider: 'googleVerification', id: m[1], label: 'Google site verification' })
  for (const m of src.matchAll(/content=["']([\w-]{10,100})["']\s+name=["']google-site-verification["']/g)) add({ provider: 'googleVerification', id: m[1], label: 'Google site verification' })
  for (const m of src.matchAll(/name=["']msvalidate\.01["']\s+content=["']([A-F0-9]{32})["']/gi)) add({ provider: 'bingVerification', id: m[1], label: 'Bing site verification' })
  if (/\bUA-\d{4,10}-\d{1,4}\b/.test(src)) warnings.push('A Universal Analytics ID (UA-…) was found. Google retired Universal Analytics; it is ignored.')
  if (/\bAW-\d{6,12}\b/.test(src)) warnings.push('A Google Ads conversion ID (AW-…) was found. Ads tags are not managed here; add them inside Google Tag Manager.')
  if (!detected.length && !warnings.length) warnings.push('No GA4, Tag Manager, Meta Pixel or verification ID was found in the pasted text.')
  if (detected.filter((d) => d.provider === 'ga4').length > 1) warnings.push('More than one GA4 ID was found: choose the one for this website.')
  return { detected, warnings }
}
