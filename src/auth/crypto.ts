import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

import { requireSecret } from './config'

/** 256-bit URL-safe random token (cookies, links). */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')

/** Fast hash for high-entropy random tokens (lookup key). */
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** Keyed HMAC with the server-side AUTH_SECRET: used for OTPs, recovery codes and rate-limit keys. */
export const hmac = (purpose: string, value: string) =>
  createHmac('sha256', requireSecret('AUTH_SECRET')).update(`${purpose}\u0000${value}`).digest('hex')

export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'hex')
  const bb = Buffer.from(b, 'hex')
  return ab.length === bb.length && ab.length > 0 && timingSafeEqual(ab, bb)
}

/** Uniformly random six-digit code from the OS CSPRNG. */
export const sixDigitCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0')

/** Recovery code: 10 random chars from an unambiguous alphabet, shown as xxxxx-xxxxx. */
export function recoveryCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  let out = ''
  for (let i = 0; i < 10; i++) out += alphabet[randomInt(0, alphabet.length)]
  return `${out.slice(0, 5)}-${out.slice(5)}`
}

export const normaliseRecoveryCode = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, '')

/** AES-256-GCM for secrets we must read back (TOTP seeds). */
export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', requireSecret('MFA_ENCRYPTION_KEY'), iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString('base64url')).join('.')
}

export function decrypt(payload: string): string {
  const [iv, tag, enc] = payload.split('.').map((p) => Buffer.from(p, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', requireSecret('MFA_ENCRYPTION_KEY'), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8')
}
