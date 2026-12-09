/**
 * What the public site may load. Only IDs and modes reach the browser; never secrets. Tracking is
 * off on non-production hosts unless ANALYTICS_INSPECT_LOCAL=true, which enables the local event
 * inspector only (no provider scripts, nothing sent).
 */
import { unstable_cache } from 'next/cache'

import { NON_PRODUCTION_HOST } from '@/lib/env'
import { getPayloadClient } from '@/lib/payload'
import { PAGES_TAG } from '@/site-pages/revalidate'

export type PublicAnalytics = {
  mode: 'live' | 'inspect' | 'off'
  reason: string
  ga4: string | null
  gtm: string | null
  metaPixel: string | null
  /** Whether GA4/Meta run inside GTM (the direct tags are then suppressed). */
  ga4ViaGtm: boolean
  metaViaGtm: boolean
  consent: { message: string; privacyUrl: string }
  bingVerification: string | null
}

/** Paths where nothing is tracked, whatever the settings. */
export const UNTRACKED_PREFIXES = ['/admin', '/studio', '/preview', '/forms/preview', '/auth', '/api', '/page-api', '/form-api']

const load = unstable_cache(
  async () => {
    const payload = await getPayloadClient()
    return payload.findGlobal({ slug: 'analytics-settings', depth: 0, overrideAccess: true })
  },
  ['analytics-settings-public'],
  { tags: [PAGES_TAG], revalidate: 3600 },
)

export async function getPublicAnalytics(): Promise<PublicAnalytics> {
  let s: Awaited<ReturnType<typeof load>> | null = null
  try {
    s = await load()
  } catch {
    s = null
  }
  const ga4Mode = s?.ga4?.mode ?? 'off'
  const metaMode = s?.meta?.mode ?? 'off'
  const gtm = s?.gtm?.containerId || null
  const base = {
    ga4: ga4Mode === 'direct' ? (s?.ga4?.measurementId ?? null) : null,
    gtm,
    metaPixel: metaMode === 'direct' ? (s?.meta?.pixelId ?? null) : null,
    ga4ViaGtm: ga4Mode === 'gtm' && Boolean(gtm),
    metaViaGtm: metaMode === 'gtm' && Boolean(gtm),
    consent: { message: s?.consent?.message ?? '', privacyUrl: s?.consent?.privacyUrl ?? '/privacy' },
    bingVerification: s?.bingVerification ?? null,
  }
  const anything = Boolean(base.ga4 || base.gtm || base.metaPixel)
  if (process.env.ANALYTICS_DISABLED === 'true') return { ...base, mode: 'off', reason: 'ANALYTICS_DISABLED is set' }
  if (NON_PRODUCTION_HOST || process.env.ROBOTS_NOINDEX === 'true') {
    return process.env.ANALYTICS_INSPECT_LOCAL === 'true' ? { ...base, mode: 'inspect', reason: 'Local inspector only: nothing is sent from local or staging hosts' } : { ...base, mode: 'off', reason: 'Tracking is off on local and staging hosts' }
  }
  if (!anything) return { ...base, mode: 'off', reason: 'No tag is switched on' }
  return { ...base, mode: 'live', reason: 'Tags load after visitor consent' }
}
