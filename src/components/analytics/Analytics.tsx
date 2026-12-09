import { jsonLdString } from '@/site-pages/schema'
/** Server wrapper: passes only public IDs/modes to the client tracker. Renders nothing when tracking is off. */
import { Suspense } from 'react'

import { getPublicAnalytics } from '@/analytics/config'

import { Tracker } from './Tracker'

export async function Analytics() {
  const config = await getPublicAnalytics()
  if (config.mode === 'off') return null
  return (
    <Suspense fallback={null}>
      <Tracker config={config} />
      {/* Machine-readable marker used by “Test connection” to confirm the live page is configured. */}
      <script type="application/json" id="ich-analytics" dangerouslySetInnerHTML={{ __html: jsonLdString({ ga4: config.ga4, gtm: config.gtm, meta: config.metaPixel, ga4ViaGtm: config.ga4ViaGtm, metaViaGtm: config.metaViaGtm }) }} />
    </Suspense>
  )
}

/** Footer link that reopens the consent choices (handled by the tracker). */
export async function CookieSettingsLink({ className }: { className?: string }) {
  const config = await getPublicAnalytics()
  if (config.mode === 'off') return null
  return (
    <a href="#cookie-settings" className={className}>
      Cookie settings
    </a>
  )
}
