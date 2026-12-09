import { audit } from './audit'
import { AUTH, COOKIES } from './config'
import { q } from './db'
import { AuthError } from './errors'
import { maskEmail, sendMail } from './mail'
import {
  confirmTotpEnrolment,
  generateRecoveryCodes,
  hasMfa,
  mfaSummary,
  passkeyAuthenticationOptions,
  passkeyAuthenticationVerify,
  passkeyRegistrationOptions,
  passkeyRegistrationVerify,
  removePasskey,
  startTotpEnrolment,
  useRecoveryCode,
  verifyTotp,
} from './mfa'
import { issueChallenge, verifyChallenge } from './otp'
import { assertStrongPassword, hashPassword, verifyPassword } from './password'
import { countEvents, enforce, recordEvent } from './rateLimit'
import type { ReqInfo } from './request'
import {
  type CookieJar,
  getSession,
  hasRecentReauth,
  markReauthPending,
  reauthPendingValid,
  recordSessionMfaFailure,
  revokeAllForUser,
  revokeSession,
  rotateSession,
  type Session,
  type Stage,
} from './sessions'
import { findUserByEmail, findUserById, getPasswordHash, isValidEmail, normaliseEmail, setPasswordHash, updateUserFields, type UserRow } from './users'

const MIN15 = 15 * 60_000
// Clear, specific messages (requested). Failed attempts are rate-limited per account and per IP.
const NOT_REGISTERED = 'You are not registered with this email. Ask the Super Admin for an invitation.'
const WRONG_PASSWORD = 'Incorrect password. Please try again.'
const ACCOUNT_DISABLED = 'Your access has been turned off. Contact the Super Admin.'

export type Ctx = { headers: Headers; info: ReqInfo; jar: CookieJar }

/* ---------------- helpers ---------------- */

export async function requireSession(headers: Headers, stages: Stage[]): Promise<{ session: Session; user: UserRow }> {
  const session = await getSession(headers, stages)
  if (!session) throw new AuthError('Please sign in again.', 401, 'not_signed_in')
  const user = await findUserById(session.user_id)
  if (!user || user.status === 'disabled') {
    await revokeSession(session.id, 'user_unavailable')
    throw new AuthError('Please sign in again.', 401, 'not_signed_in')
  }
  return { session, user }
}

export function requireRecentReauth(session: Session) {
  if (!hasRecentReauth(session)) {
    throw new AuthError('For your security, confirm your password and second factor first.', 403, 'reauth_required')
  }
}

/** A session in which a second factor may be checked: login ('mfa') or re-authentication (full + password just checked). */
async function secondFactorSession(headers: Headers) {
  const session = await getSession(headers, ['mfa', 'full'])
  if (!session) throw new AuthError('Please sign in again.', 401, 'not_signed_in')
  if (session.stage === 'full' && !reauthPendingValid(session)) {
    throw new AuthError('Confirm your password first.', 403, 'reauth_password_required')
  }
  const user = await findUserById(session.user_id)
  if (!user || user.status !== 'active') throw new AuthError('Please sign in again.', 401, 'not_signed_in')
  return { session, user, purpose: session.stage === 'mfa' ? ('login' as const) : ('reauth' as const) }
}

async function secondFactorSucceeded(ctx: Ctx, session: Session, user: UserRow, purpose: 'login' | 'reauth', method: string) {
  // Rotate: a new full session with a fresh re-authentication timestamp.
  await rotateSession(ctx.jar, session, user.id, 'full', ctx.info, { reauth: true })
  await audit({
    event: purpose === 'login' ? 'login.mfa_ok' : 'reauth.ok',
    outcome: 'success',
    actorId: user.id,
    subjectUserId: user.id,
    email: user.email,
    ...ctx.info,
    details: { method },
  })
  return { next: purpose === 'login' ? '/admin' : null }
}

async function secondFactorFailed(ctx: Ctx, session: Session, user: UserRow, purpose: 'login' | 'reauth', method: string) {
  await recordEvent('mfa_fail_user', String(user.id))
  const revoked = await recordSessionMfaFailure(session.id)
  await audit({
    event: purpose === 'login' ? 'login.mfa_failed' : 'reauth.failed',
    outcome: 'failure',
    actorId: user.id,
    subjectUserId: user.id,
    email: user.email,
    ...ctx.info,
    details: { method },
  })
  if (revoked) {
    ctx.jar.clear(COOKIES.session)
    throw new AuthError('Too many incorrect attempts. Please sign in again.', 401, 'not_signed_in')
  }
  throw new AuthError('That code is incorrect or has already been used.', 400, 'wrong_code')
}

/* ---------------- login ---------------- */

export async function login(ctx: Ctx, body: Record<string, unknown>) {
  const email = typeof body.email === 'string' ? normaliseEmail(body.email) : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!email || !password) throw new AuthError('Enter your email and password.')

  await enforce('login_fail_ip', ctx.info.ip, AUTH.loginFailuresPerIpPer15m, MIN15, 'Too many failed sign-ins from this network. Try again in 15 minutes.')
  await enforce('login_fail_account', email, AUTH.loginFailuresPerAccountPer15m, MIN15, 'Too many failed sign-ins for this account. Try again in 15 minutes.')

  const user = await findUserByEmail(email)
  const ok = await verifyPassword(user ? await getPasswordHash(user.id) : null, password)
  if (!user || !ok || user.status === 'disabled') {
    await recordEvent('login_fail_ip', ctx.info.ip)
    await recordEvent('login_fail_account', email)
    const reason = !user ? 'not_registered' : !ok ? 'wrong_password' : 'account_disabled'
    await audit({ event: 'login.password_failed', outcome: 'failure', email, subjectUserId: user?.id, ...ctx.info, details: { reason } })
    if (!user) throw new AuthError(NOT_REGISTERED, 404, 'not_registered')
    if (!ok) throw new AuthError(WRONG_PASSWORD, 401, 'wrong_password')
    throw new AuthError(ACCOUNT_DISABLED, 403, 'account_disabled')
  }

  const current = await getSession(ctx.headers)
  const needsEnrolment = user.status === 'pending_mfa' || !(await hasMfa(user.id))
  await rotateSession(ctx.jar, current, user.id, needsEnrolment ? 'enrol' : 'mfa', ctx.info)
  await audit({ event: 'login.password_ok', outcome: 'success', actorId: user.id, subjectUserId: user.id, email, ...ctx.info })
  return { next: needsEnrolment ? '/auth/mfa/setup' : '/auth/mfa' }
}

export async function logout(ctx: Ctx) {
  const session = await getSession(ctx.headers)
  if (session) {
    await revokeSession(session.id, 'logout')
    await audit({ event: 'logout', outcome: 'info', actorId: session.user_id, subjectUserId: session.user_id, ...ctx.info })
  }
  ctx.jar.clear(COOKIES.session)
  return { next: '/auth/login' }
}

export async function logoutEverywhere(ctx: Ctx) {
  const { session, user } = await requireSession(ctx.headers, ['full'])
  const n = await revokeAllForUser(user.id, 'logout_everywhere', session.id)
  await audit({ event: 'session.revoked_all', outcome: 'info', actorId: user.id, subjectUserId: user.id, ...ctx.info, details: { revoked: n } })
  // Rotate the current one as well.
  await rotateSession(ctx.jar, session, user.id, 'full', ctx.info)
  return { revoked: n }
}

/* ---------------- second factor at login / re-authentication ---------------- */

export async function mfaWithTotp(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user, purpose } = await secondFactorSession(ctx.headers)
  await enforce('mfa_fail_user', String(user.id), AUTH.mfaFailuresPerUserPer15m, MIN15, 'Too many incorrect codes. Try again in 15 minutes.')
  if (await verifyTotp(user.id, user.email, body.code)) return secondFactorSucceeded(ctx, session, user, purpose, 'totp')
  return secondFactorFailed(ctx, session, user, purpose, 'totp')
}

export async function mfaWithRecoveryCode(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user, purpose } = await secondFactorSession(ctx.headers)
  await enforce('mfa_fail_user', String(user.id), AUTH.mfaFailuresPerUserPer15m, MIN15, 'Too many incorrect codes. Try again in 15 minutes.')
  if (await useRecoveryCode(user.id, body.code)) {
    await audit({ event: 'login.recovery_code_used', outcome: 'success', actorId: user.id, subjectUserId: user.id, email: user.email, ...ctx.info })
    const left = (await mfaSummary(user.id)).recoveryCodesLeft
    const result = await secondFactorSucceeded(ctx, session, user, purpose, 'recovery_code')
    return { ...result, recoveryCodesLeft: left }
  }
  return secondFactorFailed(ctx, session, user, purpose, 'recovery_code')
}

export async function mfaPasskeyOptions(ctx: Ctx) {
  const { session, user, purpose } = await secondFactorSession(ctx.headers)
  return passkeyAuthenticationOptions(user.id, session.id, purpose)
}

export async function mfaPasskeyVerify(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user, purpose } = await secondFactorSession(ctx.headers)
  await enforce('mfa_fail_user', String(user.id), AUTH.mfaFailuresPerUserPer15m, MIN15, 'Too many failed attempts. Try again in 15 minutes.')
  if (await passkeyAuthenticationVerify(user.id, session.id, purpose, body.response)) return secondFactorSucceeded(ctx, session, user, purpose, 'passkey')
  return secondFactorFailed(ctx, session, user, purpose, 'passkey')
}

/** Step 1 of re-authentication: password. Step 2 is any second factor above. */
export async function reauthPassword(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await requireSession(ctx.headers, ['full'])
  await enforce('login_fail_account', user.email, AUTH.loginFailuresPerAccountPer15m, MIN15, 'Too many failed attempts. Try again in 15 minutes.')
  const ok = await verifyPassword(await getPasswordHash(user.id), typeof body.password === 'string' ? body.password : '')
  if (!ok) {
    await recordEvent('login_fail_account', user.email)
    await audit({ event: 'reauth.failed', outcome: 'failure', actorId: user.id, subjectUserId: user.id, ...ctx.info, details: { method: 'password' } })
    throw new AuthError('That password is incorrect.', 401, 'bad_credentials')
  }
  await markReauthPending(session.id)
  return { next: 'second_factor', methods: await mfaSummary(user.id) }
}

/* ---------------- MFA enrolment and management ---------------- */

/** Enrolment is allowed for a new account (enrol stage) or a signed-in user who just re-authenticated. */
async function enrolmentContext(headers: Headers) {
  const { session, user } = await requireSession(headers, ['enrol', 'full'])
  if (session.stage === 'full') requireRecentReauth(session)
  return { session, user }
}

export async function totpStart(ctx: Ctx) {
  const { user } = await enrolmentContext(ctx.headers)
  return startTotpEnrolment(user.id, user.email)
}

export async function totpConfirm(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await enrolmentContext(ctx.headers)
  await enforce('mfa_fail_user', String(user.id), AUTH.mfaFailuresPerUserPer15m, MIN15, 'Too many incorrect codes. Try again in 15 minutes.')
  if (!(await confirmTotpEnrolment(user.id, user.email, body.code))) {
    await recordEvent('mfa_fail_user', String(user.id))
    throw new AuthError('That code is incorrect. Check the time on your phone and try again.', 400, 'wrong_code')
  }
  await audit({ event: 'mfa.totp_enrolled', outcome: 'success', actorId: user.id, subjectUserId: user.id, ...ctx.info })
  return finishEnrolment(ctx, session, user)
}

export async function passkeyRegisterOptions(ctx: Ctx) {
  const { session, user } = await enrolmentContext(ctx.headers)
  return passkeyRegistrationOptions(user, session.id)
}

export async function passkeyRegisterVerify(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await enrolmentContext(ctx.headers)
  await passkeyRegistrationVerify(user.id, session.id, body.response, body.name)
  await audit({ event: 'mfa.passkey_enrolled', outcome: 'success', actorId: user.id, subjectUserId: user.id, ...ctx.info })
  return finishEnrolment(ctx, session, user)
}

export async function passkeyRemove(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await requireSession(ctx.headers, ['full'])
  requireRecentReauth(session)
  const summary = await mfaSummary(user.id)
  if (!summary.totp && summary.passkeys.length <= 1) {
    throw new AuthError('Add another passkey or an authenticator app before removing your last passkey.', 400, 'last_factor')
  }
  if (!(await removePasskey(user.id, String(body.id ?? '')))) throw new AuthError('Passkey not found.', 404, 'not_found')
  await audit({ event: 'mfa.passkey_removed', outcome: 'success', actorId: user.id, subjectUserId: user.id, ...ctx.info })
  await rotateSession(ctx.jar, session, user.id, 'full', ctx.info, { reauth: true })
  return { ok: true }
}

/**
 * After the first factor is enrolled: issue recovery codes, activate the account (and, for the first
 * owner, mark setup complete), then rotate into a full session. For active users replacing a factor,
 * rotate the session as a privilege-relevant change.
 */
async function finishEnrolment(ctx: Ctx, session: Session, user: UserRow) {
  if (user.status !== 'pending_mfa') {
    // Re-enrolment after local owner recovery: the old recovery codes were deleted, so issue new ones.
    const { rows: left } = await q(`SELECT 1 FROM ich_auth_recovery_codes WHERE user_id = $1 AND used_at IS NULL LIMIT 1`, [user.id])
    await rotateSession(ctx.jar, session, user.id, 'full', ctx.info, { reauth: true })
    if (!left[0]) {
      const codes = await generateRecoveryCodes(user.id)
      await audit({ event: 'mfa.recovery_codes_generated', outcome: 'success', actorId: user.id, subjectUserId: user.id, ...ctx.info })
      return { next: '/admin', recoveryCodes: codes }
    }
    return { next: '/auth/account' }
  }

  if (user.role === 'owner') {
    const { rows } = await q(
      `UPDATE ich_auth_setup SET activated_at = now() WHERE id = 1 AND owner_user_id = $1 AND activated_at IS NULL RETURNING id`,
      [user.id],
    )
    const { rows: alreadyOwner } = await q(`SELECT 1 FROM ich_auth_setup WHERE id = 1 AND owner_user_id = $1 AND activated_at IS NOT NULL`, [user.id])
    if (!rows[0] && !alreadyOwner[0]) throw new AuthError('Owner setup is no longer valid. Run the setup command again.', 409, 'owner_claimed')
  }

  const codes = await generateRecoveryCodes(user.id)
  await updateUserFields(user.id, { status: 'active' })
  await audit({ event: 'mfa.recovery_codes_generated', outcome: 'success', actorId: user.id, subjectUserId: user.id, ...ctx.info })
  await audit({
    event: user.role === 'owner' ? 'owner_setup.completed' : 'account.activated',
    outcome: 'success',
    actorId: user.id,
    subjectUserId: user.id,
    email: user.email,
    ...ctx.info,
    details: { role: user.role },
  })
  await rotateSession(ctx.jar, session, user.id, 'full', ctx.info, { reauth: true })
  return { next: '/admin', recoveryCodes: codes }
}

export async function regenerateRecoveryCodes(ctx: Ctx) {
  const { session, user } = await requireSession(ctx.headers, ['full'])
  requireRecentReauth(session)
  const codes = await generateRecoveryCodes(user.id)
  await audit({ event: 'mfa.recovery_codes_generated', outcome: 'success', actorId: user.id, subjectUserId: user.id, ...ctx.info })
  await rotateSession(ctx.jar, session, user.id, 'full', ctx.info, { reauth: true })
  return { recoveryCodes: codes }
}

/* ---------------- status for the UI ---------------- */

export async function me(ctx: Ctx) {
  const session = await getSession(ctx.headers)
  if (!session) return { signedIn: false }
  const user = await findUserById(session.user_id)
  if (!user) return { signedIn: false }
  return {
    signedIn: true,
    stage: session.stage,
    reauthRecent: hasRecentReauth(session),
    reauthPasswordDone: session.stage === 'full' && reauthPendingValid(session),
    user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status },
    mfa: await mfaSummary(user.id),
  }
}

/* ---------------- password reset (MFA stays required) ---------------- */

export async function forgotPassword(ctx: Ctx, body: Record<string, unknown>) {
  const email = typeof body.email === 'string' ? normaliseEmail(body.email) : ''
  if (!isValidEmail(email)) throw new AuthError('Enter a valid email address.')
  await enforce('reset_ip', ctx.info.ip, 10, 3_600_000, 'Too many reset requests from this network. Try again later.')
  await recordEvent('reset_ip', ctx.info.ip)

  const user = await findUserByEmail(email)
  await audit({ event: 'password.reset_requested', outcome: 'info', email, subjectUserId: user?.id, ...ctx.info })
  if (!user) throw new AuthError(NOT_REGISTERED, 404, 'not_registered')
  if (user.status === 'disabled') throw new AuthError(ACCOUNT_DISABLED, 403, 'account_disabled')
  const sent = await issueChallenge({ purpose: 'password_reset', subject: { userId: user.id }, email: user.email, info: ctx.info })
  if (!sent.delivered) throw new AuthError('We couldn’t send the email right now. Please try again in a moment.', 503, 'delivery_failed')
  return { ok: true, resendInSeconds: sent.resendInSeconds, message: `We sent a 6-digit code to ${user.email}. It expires in 5 minutes.` }
}

export async function resetPassword(ctx: Ctx, body: Record<string, unknown>) {
  const email = typeof body.email === 'string' ? normaliseEmail(body.email) : ''
  const user = email ? await findUserByEmail(email) : null
  if (!user || user.status === 'disabled') {
    await recordEvent('otp_fail_ip', ctx.info.ip)
    throw new AuthError('That code is no longer valid. Request a new code.', 400, 'no_active_code')
  }
  const password = await assertStrongPassword(body.password, [user.name, user.email, user.email.split('@')[0]])
  await verifyChallenge({ purpose: 'password_reset', subject: { userId: user.id }, email: user.email, code: body.code, info: ctx.info })
  await setPasswordHash(user.id, await hashPassword(password))
  const revoked = await revokeAllForUser(user.id, 'password_reset')
  ctx.jar.clear(COOKIES.session)
  await audit({ event: 'password.reset_completed', outcome: 'success', subjectUserId: user.id, email: user.email, ...ctx.info, details: { sessionsRevoked: revoked } })
  await sendMail(user.email, 'Your Indian Craft Hub password was changed', 'Your password was just reset. Your two-step verification is unchanged and still required to sign in.\n\nIf this wasn\'t you, contact the site owner immediately.')
  return { next: '/auth/login', message: 'Password updated. Sign in with your new password and your second factor.' }
}

/* ---------------- email change (re-auth + code to the new address) ---------------- */

export async function emailChangeStart(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await requireSession(ctx.headers, ['full'])
  requireRecentReauth(session)
  const email = typeof body.email === 'string' ? normaliseEmail(body.email) : ''
  if (!isValidEmail(email)) throw new AuthError('Enter a valid email address.')
  if (email === user.email) throw new AuthError('That is already your email address.')
  if (await findUserByEmail(email)) throw new AuthError('Another account already uses that email.', 409, 'email_taken')
  await audit({ event: 'email.change_requested', outcome: 'info', actorId: user.id, subjectUserId: user.id, email, ...ctx.info })
  const sent = await issueChallenge({ purpose: 'email_change', subject: { userId: user.id }, email, info: ctx.info, actorId: user.id })
  return { email, ...sent }
}

export async function emailChangeConfirm(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await requireSession(ctx.headers, ['full'])
  requireRecentReauth(session)
  const email = typeof body.email === 'string' ? normaliseEmail(body.email) : ''
  await verifyChallenge({ purpose: 'email_change', subject: { userId: user.id }, email, code: body.code, info: ctx.info })
  if (await findUserByEmail(email)) throw new AuthError('Another account already uses that email.', 409, 'email_taken')
  const oldEmail = user.email
  await updateUserFields(user.id, { email, emailVerifiedAt: new Date().toISOString() })
  await rotateSession(ctx.jar, session, user.id, 'full', ctx.info, { reauth: true })
  await audit({ event: 'email.changed', outcome: 'success', actorId: user.id, subjectUserId: user.id, email, ...ctx.info, details: { from: maskEmail(oldEmail) } })
  await sendMail(oldEmail, 'Your Indian Craft Hub email address was changed', `The email address on your account was changed to ${maskEmail(email)}.\n\nIf this wasn't you, contact the site owner immediately.`)
  return { email }
}

/** For the login page: whether sign-in is currently throttled for this IP (UI hint only). */
export const loginThrottled = async (ip: string) => (await countEvents('login_fail_ip', ip, MIN15)) >= AUTH.loginFailuresPerIpPer15m
