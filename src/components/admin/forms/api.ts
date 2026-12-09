'use client'

/** Staff calls to /form-api/admin: same-origin JSON with the site's double-submit CSRF token. */
let csrf: string | null = null

async function token(force = false) {
  if (!csrf || force) {
    const res = await fetch('/auth/api/csrf', { credentials: 'same-origin', cache: 'no-store' })
    csrf = ((await res.json()) as { token: string }).token
  }
  return csrf
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function formsAdmin<T = any>(op: string, body: Record<string, unknown> = {}, retried = false): Promise<T> {
  const res = await fetch('/form-api/admin', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-ich-csrf': await token() },
    body: JSON.stringify({ ...body, op }),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (res.status === 403 && data.code === 'csrf' && !retried) {
    await token(true)
    return formsAdmin<T>(op, body, true)
  }
  if (!res.ok) throw new Error(String(data.error ?? 'Something went wrong.'))
  return data as T
}
