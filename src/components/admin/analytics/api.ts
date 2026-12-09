'use client'

/** Staff calls to /analytics-api with the site's double-submit CSRF token. */
// One shared request: every fetch of /auth/api/csrf rotates the cookie, so parallel callers must not
// each fetch their own token (the earlier ones would then fail the double-submit check).
let csrf: Promise<string> | null = null
function token(force?: string) {
  if (!csrf || (force && csrf === staleOf(force))) {
    const p = fetch('/auth/api/csrf', { credentials: 'same-origin', cache: 'no-store' }).then(async (r) => ((await r.json()) as { token: string }).token)
    p.catch(() => (csrf = null))
    csrf = p
  }
  return csrf
}
const sent = new Map<string, Promise<string>>()
const staleOf = (t: string) => sent.get(t)

export class AnalyticsError extends Error {
  constructor(
    message: string,
    public status: number,
    public kind: string,
  ) {
    super(message)
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function analyticsPost<T = any>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  return staffPost<T>('/analytics-api', action, body)
}

/** POST to a staff API (/analytics-api, /ai-api) with the shared CSRF token; retries once on a stale token. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function staffPost<T = any>(base: string, action: string, body: Record<string, unknown> = {}, retried = false): Promise<T> {
  const promise = token()
  const t = await promise
  sent.set(t, promise)
  const res = await fetch(`${base}/${action}`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-ich-csrf': t },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (res.status === 403 && data.code === 'csrf' && !retried) {
    await token(t) // refreshes only if nobody else has already replaced this token
    return staffPost<T>(base, action, body, true)
  }
  if (!res.ok) throw new AnalyticsError(String(data.error ?? 'Something went wrong.'), res.status, String(data.kind ?? data.code ?? ''))
  return data as T
}
