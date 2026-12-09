'use client'

/** Client for /auth/api/*: same-origin JSON with a double-submit CSRF token. */
export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
    public data: Record<string, unknown>,
  ) {
    super(message)
  }
}

let csrf: string | null = null

async function csrfToken(force = false): Promise<string> {
  if (!csrf || force) {
    const res = await fetch('/auth/api/csrf', { credentials: 'same-origin', cache: 'no-store' })
    csrf = ((await res.json()) as { token: string }).token
  }
  return csrf
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(action: string, body: Record<string, unknown> = {}, retried = false): Promise<T> {
  const res = await fetch(`/auth/api/${action}`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-ich-csrf': await csrfToken() },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (res.status === 403 && data.code === 'csrf' && !retried) {
    await csrfToken(true)
    return api<T>(action, body, true)
  }
  if (!res.ok) throw new ApiError(String(data.error ?? 'Something went wrong.'), String(data.code ?? 'error'), res.status, data)
  return data as T
}

/** Read a token from the URL fragment (#t=…) and remove it from the address bar and history. */
export function takeFragmentToken(): string | null {
  if (typeof window === 'undefined') return null
  const match = window.location.hash.match(/(?:^#|&)t=([A-Za-z0-9_-]{20,100})/)
  if (!match) return null
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  return match[1]
}

/** Only allow redirects within this site's auth/admin areas. */
export const safeNext = (next: string | null | undefined, fallback = '/admin') =>
  next && /^\/(admin|auth)(\/|$|\?)/.test(next) && !next.startsWith('//') ? next : fallback
