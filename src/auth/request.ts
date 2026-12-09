/** Per-request facts used by limits and the audit log. */
export type ReqInfo = { ip: string; userAgent: string }

/**
 * Client IP. Next's Node server appends the socket address as the last X-Forwarded-For entry,
 * so by default we trust only that one. Behind a reverse proxy set TRUST_PROXY_HOPS to the number
 * of proxies you control.
 */
export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for')
  if (xff) {
    const parts = xff.split(',').map((p) => p.trim()).filter(Boolean)
    const hops = Math.max(0, Number(process.env.TRUST_PROXY_HOPS || 0))
    const pick = parts[Math.max(0, parts.length - 1 - hops)]
    if (pick) return pick
  }
  return headers.get('x-real-ip') || 'unknown'
}

export const reqInfo = (headers: Headers): ReqInfo => ({
  ip: clientIp(headers),
  userAgent: (headers.get('user-agent') || '').slice(0, 300),
})

export function readCookie(headers: Headers, name: string): string | null {
  const raw = headers.get('cookie')
  if (!raw) return null
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim())
  }
  return null
}
