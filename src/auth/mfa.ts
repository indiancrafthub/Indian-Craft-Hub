import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { Secret, TOTP } from 'otpauth'
import QRCode from 'qrcode'

import { AUTH, WEBAUTHN } from './config'
import { decrypt, encrypt, hmac, normaliseRecoveryCode, recoveryCode } from './crypto'
import { q } from './db'
import { AuthError } from './errors'

/* ---------------- TOTP (authenticator apps) ---------------- */

const totpFor = (secretBase32: string, label: string, issuer = 'Admin') =>
  new TOTP({ issuer, label, algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secretBase32) })

export async function startTotpEnrolment(userId: number, email: string) {
  const secret = new Secret({ size: 20 })
  // Only one pending (unconfirmed) secret at a time.
  await q(`DELETE FROM ich_auth_totp WHERE user_id = $1 AND confirmed_at IS NULL`, [userId])
  await q(`INSERT INTO ich_auth_totp (user_id, secret_enc) VALUES ($1, $2)`, [userId, encrypt(secret.base32)])
  const { brandName } = await import('@/lib/brand')
  const uri = totpFor(secret.base32, email, (await brandName()) || 'Admin').toString()
  return { uri, secret: secret.base32, qrSvg: await QRCode.toString(uri, { type: 'svg', margin: 1, width: 220 }) }
}

/** Check a code against the pending secret; on success it replaces any previous authenticator. */
export async function confirmTotpEnrolment(userId: number, email: string, code: unknown): Promise<boolean> {
  const token = cleanTotp(code)
  const { rows } = await q<{ id: string; secret_enc: string }>(
    `SELECT id, secret_enc FROM ich_auth_totp
      WHERE user_id = $1 AND confirmed_at IS NULL AND created_at > now() - interval '15 minutes'
      ORDER BY created_at DESC LIMIT 1`,
    [userId],
  )
  const row = rows[0]
  if (!row) throw new AuthError('Start authenticator setup again: the QR code has expired.', 400, 'totp_expired')
  const delta = totpFor(decrypt(row.secret_enc), email).validate({ token, window: 1 })
  if (delta === null) return false
  const step = currentStep() + delta
  await q(`DELETE FROM ich_auth_totp WHERE user_id = $1 AND id <> $2`, [userId, row.id])
  await q(`UPDATE ich_auth_totp SET confirmed_at = now(), last_used_step = $2 WHERE id = $1`, [row.id, step])
  return true
}

/** Verify a login/reauth code. Each 30-second code can be used once (replay protection). */
export async function verifyTotp(userId: number, email: string, code: unknown): Promise<boolean> {
  const token = cleanTotp(code)
  const { rows } = await q<{ id: string; secret_enc: string }>(
    `SELECT id, secret_enc FROM ich_auth_totp WHERE user_id = $1 AND confirmed_at IS NOT NULL LIMIT 1`,
    [userId],
  )
  if (!rows[0]) return false
  const delta = totpFor(decrypt(rows[0].secret_enc), email).validate({ token, window: 1 })
  if (delta === null) return false
  const step = currentStep() + delta
  const { rows: ok } = await q(
    `UPDATE ich_auth_totp SET last_used_step = $2 WHERE id = $1 AND (last_used_step IS NULL OR last_used_step < $2) RETURNING id`,
    [rows[0].id, step],
  )
  return Boolean(ok[0])
}

const currentStep = () => Math.floor(Date.now() / 1000 / 30)

function cleanTotp(code: unknown): string {
  const c = typeof code === 'string' ? code.replace(/\s/g, '') : ''
  if (!/^\d{6}$/.test(c)) throw new AuthError('Enter the 6-digit code from your authenticator app.', 400, 'invalid_code')
  return c
}

/* ---------------- Passkeys (WebAuthn) ---------------- */

type PasskeyRow = { id: string; credential_id: string; public_key: string; counter: string; transports: string | null; name: string; created_at: Date; last_used_at: Date | null }

export async function listPasskeys(userId: number) {
  const { rows } = await q<PasskeyRow>(
    `SELECT id, credential_id, public_key, counter, transports, name, created_at, last_used_at FROM ich_auth_passkeys WHERE user_id = $1 ORDER BY created_at`,
    [userId],
  )
  return rows
}

async function storeChallenge(sessionId: string, purpose: string, challenge: string) {
  await q(`DELETE FROM ich_auth_webauthn_challenges WHERE session_id = $1 AND purpose = $2`, [sessionId, purpose])
  await q(
    `INSERT INTO ich_auth_webauthn_challenges (session_id, purpose, challenge, expires_at)
     VALUES ($1, $2, $3, now() + ($4::bigint * interval '1 millisecond'))`,
    [sessionId, purpose, challenge, AUTH.webauthnChallengeTtlMs],
  )
}

/** Take (and consume) the pending challenge for this session: each challenge works once. */
async function takeChallenge(sessionId: string, purpose: string): Promise<string> {
  const { rows } = await q<{ challenge: string }>(
    `UPDATE ich_auth_webauthn_challenges SET consumed_at = now()
      WHERE id = (SELECT id FROM ich_auth_webauthn_challenges
                   WHERE session_id = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now()
                   ORDER BY created_at DESC LIMIT 1)
        AND consumed_at IS NULL
      RETURNING challenge`,
    [sessionId, purpose],
  )
  if (!rows[0]) throw new AuthError('The passkey request expired. Please try again.', 400, 'webauthn_expired')
  return rows[0].challenge
}

export async function passkeyRegistrationOptions(user: { id: number; email: string; name: string }, sessionId: string) {
  const existing = await listPasskeys(user.id)
  const options = await generateRegistrationOptions({
    rpName: WEBAUTHN.rpName || (await import('@/lib/brand').then((m) => m.brandName())) || 'Admin',
    rpID: WEBAUTHN.rpID,
    userName: user.email,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(`ich-user-${user.id}`),
    attestationType: 'none',
    excludeCredentials: existing.map((p) => ({ id: p.credential_id, transports: parseTransports(p.transports) })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
  })
  await storeChallenge(sessionId, 'register', options.challenge)
  return options
}

export async function passkeyRegistrationVerify(userId: number, sessionId: string, response: unknown, name: unknown) {
  const expectedChallenge = await takeChallenge(sessionId, 'register')
  let verification
  try {
    verification = await verifyRegistrationResponse({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response: response as any,
      expectedChallenge,
      expectedOrigin: WEBAUTHN.origin,
      expectedRPID: WEBAUTHN.rpID,
      requireUserVerification: true,
    })
  } catch {
    throw new AuthError('The passkey could not be verified. Please try again.', 400, 'webauthn_failed')
  }
  if (!verification.verified || !verification.registrationInfo) throw new AuthError('The passkey could not be verified.', 400, 'webauthn_failed')
  const { credential } = verification.registrationInfo
  const label = typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : 'Passkey'
  await q(
    `INSERT INTO ich_auth_passkeys (user_id, credential_id, public_key, counter, transports, name)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, credential.id, Buffer.from(credential.publicKey).toString('base64url'), credential.counter, (credential.transports ?? []).join(','), label],
  )
}

export async function passkeyAuthenticationOptions(userId: number, sessionId: string, purpose: 'login' | 'reauth') {
  const keys = await listPasskeys(userId)
  if (!keys.length) throw new AuthError('No passkey is registered for this account.', 400, 'no_passkey')
  const options = await generateAuthenticationOptions({
    rpID: WEBAUTHN.rpID,
    allowCredentials: keys.map((p) => ({ id: p.credential_id, transports: parseTransports(p.transports) })),
    userVerification: 'required',
  })
  await storeChallenge(sessionId, `auth:${purpose}`, options.challenge)
  return options
}

export async function passkeyAuthenticationVerify(userId: number, sessionId: string, purpose: 'login' | 'reauth', response: unknown): Promise<boolean> {
  const expectedChallenge = await takeChallenge(sessionId, `auth:${purpose}`)
  const credentialId = (response as { id?: unknown })?.id
  if (typeof credentialId !== 'string') return false
  const { rows } = await q<PasskeyRow>(
    `SELECT id, credential_id, public_key, counter, transports, name, created_at, last_used_at FROM ich_auth_passkeys WHERE user_id = $1 AND credential_id = $2`,
    [userId, credentialId],
  )
  const key = rows[0]
  if (!key) return false
  try {
    const result = await verifyAuthenticationResponse({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response: response as any,
      expectedChallenge,
      expectedOrigin: WEBAUTHN.origin,
      expectedRPID: WEBAUTHN.rpID,
      requireUserVerification: true,
      credential: {
        id: key.credential_id,
        publicKey: new Uint8Array(Buffer.from(key.public_key, 'base64url')),
        counter: Number(key.counter),
        transports: parseTransports(key.transports),
      },
    })
    if (!result.verified) return false
    await q(`UPDATE ich_auth_passkeys SET counter = $2, last_used_at = now() WHERE id = $1`, [key.id, result.authenticationInfo.newCounter])
    return true
  } catch {
    return false
  }
}

export async function removePasskey(userId: number, passkeyId: string) {
  const { rowCount } = await q(`DELETE FROM ich_auth_passkeys WHERE user_id = $1 AND id = $2`, [userId, passkeyId])
  return (rowCount ?? 0) > 0
}

type Transport = 'ble' | 'cable' | 'hybrid' | 'internal' | 'nfc' | 'smart-card' | 'usb'
const parseTransports = (t: string | null) => (t ? (t.split(',').filter(Boolean) as Transport[]) : undefined)

/* ---------------- Recovery codes ---------------- */

const recoveryMac = (userId: number, code: string) => hmac('recovery', `${userId}\u0000${normaliseRecoveryCode(code)}`)

/** Replace all recovery codes. The plaintext is returned once; only keyed hashes are stored. */
export async function generateRecoveryCodes(userId: number): Promise<string[]> {
  const codes = Array.from({ length: AUTH.recoveryCodeCount }, recoveryCode)
  await q(`DELETE FROM ich_auth_recovery_codes WHERE user_id = $1`, [userId])
  for (const code of codes) {
    await q(`INSERT INTO ich_auth_recovery_codes (user_id, code_hmac) VALUES ($1, $2)`, [userId, recoveryMac(userId, code)])
  }
  return codes
}

/** Spend a recovery code. Atomic: a code can only ever be used once. */
export async function useRecoveryCode(userId: number, code: unknown): Promise<boolean> {
  if (typeof code !== 'string' || normaliseRecoveryCode(code).length !== 10) return false
  const { rows } = await q(
    `UPDATE ich_auth_recovery_codes SET used_at = now() WHERE user_id = $1 AND code_hmac = $2 AND used_at IS NULL RETURNING id`,
    [userId, recoveryMac(userId, code)],
  )
  return Boolean(rows[0])
}

export async function mfaSummary(userId: number) {
  const [{ rows: totp }, passkeys, { rows: rc }] = await Promise.all([
    q(`SELECT 1 FROM ich_auth_totp WHERE user_id = $1 AND confirmed_at IS NOT NULL`, [userId]),
    listPasskeys(userId),
    q<{ n: string }>(`SELECT count(*)::text AS n FROM ich_auth_recovery_codes WHERE user_id = $1 AND used_at IS NULL`, [userId]),
  ])
  return {
    totp: totp.length > 0,
    passkeys: passkeys.map((p) => ({ id: p.id, name: p.name, createdAt: p.created_at, lastUsedAt: p.last_used_at })),
    recoveryCodesLeft: Number(rc[0].n),
  }
}

export const hasMfa = async (userId: number) => {
  const s = await mfaSummary(userId)
  return s.totp || s.passkeys.length > 0
}
