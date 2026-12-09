import { randomUUID } from 'node:crypto'

import { audit } from './audit'
import { AUTH } from './config'
import { hmac, safeEqualHex, sixDigitCode } from './crypto'
import { q } from './db'
import { AuthError, tooMany } from './errors'
import { maskEmail, sendMail } from './mail'
import { countEvents, enforce, recordEvent } from './rateLimit'
import type { ReqInfo } from './request'

export type OtpPurpose = 'registration_email' | 'email_change' | 'password_reset'

/** A challenge belongs to exactly one pending registration or one existing user. */
export type OtpSubject = { registrationId: string } | { userId: number }

type ChallengeRow = {
  id: string
  email: string
  code_hmac: string
  attempts: number
  max_attempts: number
  expires_at: Date
  consumed_at: Date | null
  superseded_at: Date | null
}

const HOUR = 3_600_000

const subjectWhere = (s: OtpSubject, first: number) =>
  'registrationId' in s
    ? { sql: `registration_id = $${first}`, param: s.registrationId as unknown }
    : { sql: `user_id = $${first}`, param: s.userId as unknown }

const subjectKey = (s: OtpSubject) => ('registrationId' in s ? `reg:${s.registrationId}` : `user:${s.userId}`)

/** The HMAC binds the code to this challenge, its email and its purpose. */
const codeMac = (purpose: OtpPurpose, challengeId: string, email: string, code: string) =>
  hmac(`otp:${purpose}`, `${challengeId}\u0000${email.toLowerCase()}\u0000${code}`)

const SUBJECTS: Record<OtpPurpose, string> = {
  registration_email: 'Your Indian Craft Hub verification code',
  email_change: 'Confirm your new Indian Craft Hub email address',
  password_reset: 'Your Indian Craft Hub password reset code',
}

const BODIES: Record<OtpPurpose, (code: string) => string> = {
  registration_email: (code) =>
    `Your verification code is: ${code}\n\nIt expires in 5 minutes. If you didn't start creating an Indian Craft Hub account, you can ignore this email.`,
  email_change: (code) =>
    `Use this code to confirm your new email address: ${code}\n\nIt expires in 5 minutes. If you didn't ask for this, ignore this email; your account is unchanged.`,
  password_reset: (code) =>
    `Your password reset code is: ${code}\n\nIt expires in 5 minutes. Resetting your password does not remove your two-step verification. If you didn't ask for this, ignore this email.`,
}

/** Seconds until another code may be sent for this subject (0 = now). Based on delivered codes only. */
export async function resendWaitSeconds(purpose: OtpPurpose, subject: OtpSubject): Promise<number> {
  const w = subjectWhere(subject, 2)
  const { rows } = await q<{ created_at: Date }>(
    `SELECT created_at FROM ich_auth_challenges
      WHERE purpose = $1 AND ${w.sql} AND delivery_status = 'sent'
      ORDER BY created_at DESC LIMIT 1`,
    [purpose, w.param],
  )
  if (!rows[0]) return 0
  const elapsed = Date.now() - new Date(rows[0].created_at).getTime()
  return Math.max(0, Math.ceil((AUTH.otpResendCooldownMs - elapsed) / 1000))
}

/**
 * Create a new code, invalidate any older one for the same subject and purpose, and email it.
 * A delivery failure leaves the account unchanged and doesn't count towards the per-email limit,
 * so the person can simply try again.
 */
export async function issueChallenge(args: {
  purpose: OtpPurpose
  subject: OtpSubject
  email: string
  info: ReqInfo
  actorId?: number | null
}): Promise<{ delivered: boolean; resendInSeconds: number }> {
  const { purpose, subject, email, info } = args

  const wait = await resendWaitSeconds(purpose, subject)
  if (wait > 0) throw tooMany(`Please wait ${wait} seconds before requesting another code.`, wait)
  await enforce('otp_send_email', email, AUTH.otpSendsPerEmailPerHour, HOUR, 'Too many codes sent to this email address. Try again in an hour.')
  await enforce('otp_send_ip', info.ip, AUTH.otpSendsPerIpPerHour, HOUR, 'Too many codes requested from this network. Try again later.')
  await recordEvent('otp_send_ip', info.ip)

  const w = subjectWhere(subject, 2)
  await q(
    `UPDATE ich_auth_challenges SET superseded_at = now()
      WHERE purpose = $1 AND ${w.sql} AND consumed_at IS NULL AND superseded_at IS NULL`,
    [purpose, w.param],
  )

  const id = randomUUID()
  const code = sixDigitCode()
  await q(
    `INSERT INTO ich_auth_challenges
       (id, purpose, registration_id, user_id, email, code_hmac, expires_at, max_attempts, delivery_status)
     VALUES ($1, $2, $3, $4, $5, $6, now() + ($7::bigint * interval '1 millisecond'), $8, 'pending')`,
    [
      id,
      purpose,
      'registrationId' in subject ? subject.registrationId : null,
      'userId' in subject ? subject.userId : null,
      email.toLowerCase(),
      codeMac(purpose, id, email, code),
      AUTH.otpTtlMs,
      AUTH.otpMaxAttempts,
    ],
  )

  const result = await sendMail(email, SUBJECTS[purpose], BODIES[purpose](code))
  const userId = 'userId' in subject ? subject.userId : null
  if (result.ok) {
    await q(`UPDATE ich_auth_challenges SET delivery_status = 'sent', delivered_at = now() WHERE id = $1`, [id])
    await recordEvent('otp_send_email', email)
    await audit({ event: 'email_otp.sent', outcome: 'success', email, subjectUserId: userId, actorId: args.actorId, ...info, details: { purpose } })
    return { delivered: true, resendInSeconds: Math.ceil(AUTH.otpResendCooldownMs / 1000) }
  }

  // Undeliverable: this code can never be used. Nothing about the account changes.
  await q(`UPDATE ich_auth_challenges SET delivery_status = 'failed', superseded_at = now() WHERE id = $1`, [id])
  await audit({ event: 'email_otp.delivery_failed', outcome: 'failure', email, subjectUserId: userId, ...info, details: { purpose, to: maskEmail(email) } })
  return { delivered: false, resendInSeconds: 0 }
}

/**
 * Check a code. Wrong guesses are counted per challenge (5) and in aggregate per subject and IP, which a
 * resend does not reset. A correct code is consumed with one conditional UPDATE, so of two concurrent
 * correct submissions exactly one succeeds.
 */
export async function verifyChallenge(args: {
  purpose: OtpPurpose
  subject: OtpSubject
  email: string
  code: unknown
  info: ReqInfo
}): Promise<{ challengeId: string }> {
  const { purpose, subject, email, info } = args
  const key = subjectKey(subject)
  const userId = 'userId' in subject ? subject.userId : null

  await enforce('otp_fail_subject', key, AUTH.otpFailuresPerSubjectPerHour, HOUR, 'Too many incorrect codes. Try again in an hour.')
  await enforce('otp_fail_ip', info.ip, AUTH.otpFailuresPerIpPerHour, HOUR, 'Too many incorrect codes from this network. Try again later.')

  const code = typeof args.code === 'string' ? args.code.replace(/\s|-/g, '') : ''
  if (!/^\d{6}$/.test(code)) throw new AuthError('Enter the 6-digit code from the email.', 400, 'invalid_code')

  const w = subjectWhere(subject, 2)
  const { rows } = await q<ChallengeRow>(
    `SELECT id, email, code_hmac, attempts, max_attempts, expires_at, consumed_at, superseded_at
       FROM ich_auth_challenges
      WHERE purpose = $1 AND ${w.sql} AND delivery_status = 'sent' AND consumed_at IS NULL AND superseded_at IS NULL
      ORDER BY created_at DESC LIMIT 1`,
    [purpose, w.param],
  )
  const ch = rows[0]
  if (!ch || ch.email !== email.toLowerCase()) {
    await failure()
    throw new AuthError('That code is no longer valid. Request a new code.', 400, 'no_active_code')
  }
  if (new Date(ch.expires_at).getTime() <= Date.now()) {
    await audit({ event: 'email_otp.expired', outcome: 'failure', email, subjectUserId: userId, ...info, details: { purpose } })
    throw new AuthError('That code has expired. Request a new code.', 410, 'code_expired')
  }
  if (ch.attempts >= ch.max_attempts) {
    throw new AuthError('Too many incorrect attempts for this code. Request a new code.', 429, 'code_locked')
  }

  if (!safeEqualHex(ch.code_hmac, codeMac(purpose, ch.id, email, code))) {
    const { rows: updated } = await q<{ attempts: number }>(
      `UPDATE ich_auth_challenges SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts`,
      [ch.id],
    )
    await failure()
    const remaining = Math.max(0, ch.max_attempts - (updated[0]?.attempts ?? ch.max_attempts))
    if (remaining === 0) {
      await audit({ event: 'email_otp.locked', outcome: 'failure', email, subjectUserId: userId, ...info, details: { purpose } })
      throw new AuthError('Too many incorrect attempts for this code. Request a new code.', 429, 'code_locked')
    }
    throw new AuthError(`That code is incorrect. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`, 400, 'wrong_code', { remaining })
  }

  const consumed = await q<{ id: string }>(
    `UPDATE ich_auth_challenges SET consumed_at = now()
      WHERE id = $1 AND consumed_at IS NULL AND superseded_at IS NULL AND expires_at > now() AND attempts < max_attempts
      RETURNING id`,
    [ch.id],
  )
  if (!consumed.rows[0]) {
    throw new AuthError('That code has already been used. Request a new code if you still need one.', 409, 'code_used')
  }
  await audit({ event: 'email_otp.verified', outcome: 'success', email, subjectUserId: userId, ...info, details: { purpose } })
  return { challengeId: ch.id }

  async function failure() {
    await recordEvent('otp_fail_subject', key)
    await recordEvent('otp_fail_ip', info.ip)
    await audit({ event: 'email_otp.failed', outcome: 'failure', email, subjectUserId: userId, ...info, details: { purpose } })
  }
}

/** Remaining guesses this hour for a subject (for UI hints only). */
export const failuresThisHour = (subject: OtpSubject) => countEvents('otp_fail_subject', subjectKey(subject), HOUR)
