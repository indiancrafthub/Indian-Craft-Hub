'use client'

/** Staff calls to /page-api: same-origin JSON with the site's double-submit CSRF token. */
let csrf: string | null = null

async function token(force = false) {
  if (!csrf || force) {
    const res = await fetch('/auth/api/csrf', { credentials: 'same-origin', cache: 'no-store' })
    csrf = ((await res.json()) as { token: string }).token
  }
  return csrf
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data: Record<string, unknown>,
  ) {
    super(message)
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pagesPost<T = any>(action: string, body: Record<string, unknown> = {}, retried = false): Promise<T> {
  const res = await fetch(`/page-api/${action}`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-ich-csrf': await token() },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (res.status === 403 && data.code === 'csrf' && !retried) {
    await token(true)
    return pagesPost<T>(action, body, true)
  }
  if (!res.ok) throw new ApiError(String(data.error ?? 'Something went wrong.'), res.status, data)
  return data as T
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pagesGet<T = any>(action: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '') as [string, string][])
  const res = await fetch(`/page-api/${action}?${qs}`, { credentials: 'same-origin', cache: 'no-store' })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new ApiError(String(data.error ?? 'Something went wrong.'), res.status, data)
  return data as T
}
