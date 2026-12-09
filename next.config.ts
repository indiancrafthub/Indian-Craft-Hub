import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  images: {
    localPatterns: [{ pathname: '/api/media/file/**' }],
  },
  // Always render <title>, description and canonical inside <head> (no streamed metadata),
  // so every crawler and a plain curl see them.
  htmlLimitedBots: /.*/,
  // Lab-test tooling runs only in the background worker; never bundle it into the web server.
  serverExternalPackages: ['lighthouse', 'chrome-launcher', 'puppeteer-core'],
  // IndexNow host verification: /<32-hex-key>.txt (answered only when IndexNow is switched on).
  async rewrites() {
    return [{ source: '/:key([a-f0-9]{32}).txt', destination: '/indexnow-key/:key' }]
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }
    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

const withPayloadConfig = withPayload(nextConfig, { devBundleServerPackages: false })

/**
 * Payload sends `Critical-CH: Sec-CH-Prefers-Color-Scheme` on every route (for the admin theme). On a
 * first visit Chrome then restarts the navigation to include that hint: a full extra round trip
 * (~600 ms on mobile in lab tests) for public pages that never use it. Keep it on /admin only.
 */
const payloadHeaders = withPayloadConfig.headers

/**
 * Security headers for every response. The CSP limits framing, <base>, plugins and form targets; it
 * does not restrict scripts (GA4, GTM and the Meta Pixel load after consent, and Next inlines its
 * bootstrap), so it cannot break tracking or static rendering. HSTS only when the site is served
 * over https. /admin and /auth add stricter framing and referrer rules in src/proxy.ts.
 */
const https = (process.env.NEXT_PUBLIC_SERVER_URL || '').startsWith('https://')
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Content-Security-Policy', value: ["frame-ancestors 'self'", "base-uri 'self'", "object-src 'none'", "form-action 'self'", ...(https ? ['upgrade-insecure-requests'] : [])].join('; ') },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  ...(https ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
]

export default {
  ...withPayloadConfig,
  poweredByHeader: false,
  async headers() {
    const list = payloadHeaders ? await payloadHeaders() : []
    return [
      ...list.map((h) => (h.source === '/:path*' && h.headers.some((x) => x.key === 'Critical-CH') ? { ...h, source: '/admin/:path*' } : h)),
      { source: '/:path*', headers: SECURITY_HEADERS },
      // Public pages: send only the origin to other sites (proxy.ts uses same-origin for /admin and /auth).
      { source: '/((?!admin|auth|studio|preview|setup|api).*)', headers: [{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] },
    ]
  },
} satisfies NextConfig
