import { hmac, safeEqualHex, sha256 } from '@/auth/crypto'

/** Short id for a confirmed subscription: hash of the token plus a signature, so it cannot be forged. */
export function conversionId(token: string): string {
  const id = sha256(`newsletter:${token}`).slice(0, 16)
  return `${id}.${hmac('signup-conversion', id).slice(0, 16)}`
}

export function verifyConversionId(value: string | undefined | null): string | null {
  const m = /^([a-f0-9]{16})\.([a-f0-9]{16})$/.exec(String(value ?? ''))
  if (!m) return null
  return safeEqualHex(hmac('signup-conversion', m[1]).slice(0, 16), m[2]) ? m[1] : null
}
