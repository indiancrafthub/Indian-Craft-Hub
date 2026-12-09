import type { MetadataRoute } from 'next'

import { absoluteUrl, NOINDEX } from '@/lib/env'
import { ROBOTS_DISALLOW } from '@/site-pages/robots'

export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  if (NOINDEX) {
    return { rules: [{ userAgent: '*', disallow: '/' }] }
  }
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ROBOTS_DISALLOW }],
    sitemap: absoluteUrl('/sitemap.xml'),
  }
}
