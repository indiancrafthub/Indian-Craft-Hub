import { hmac, safeEqualHex } from '@/auth/crypto'

/** Signed render time, so a submission that arrives impossibly fast can be treated as a bot. */
export function issueRenderToken(now = Date.now()): string {
  const ts = String(now)
  return `${ts}.${hmac('form-render', ts).slice(0, 32)}`
}

/** Milliseconds since the form was rendered, or null if the token is missing or forged. */
export function renderAge(token: string, now = Date.now()): number | null {
  const [ts, sig] = String(token || '').split('.')
  if (!ts || !sig || !/^\d{12,14}$/.test(ts)) return null
  if (!safeEqualHex(sig, hmac('form-render', ts).slice(0, 32))) return null
  return now - Number(ts)
}

export const MIN_FILL_MS = 2500

/** Cloudflare Turnstile server-side check (only when the form asks for it and keys are configured). */
export async function verifyCaptcha(token: string, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret) return true
  if (!token) return false
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    })
    const data = (await res.json()) as { success?: boolean }
    return Boolean(data.success)
  } catch {
    return false
  }
}
