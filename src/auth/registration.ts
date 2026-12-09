import { audit } from './audit'
import { AUTH, COOKIES, type Role } from './config'
import { randomToken, sha256 } from './crypto'
import { q, tx } from './db'
import { AuthError } from './errors'
import { issueChallenge, resendWaitSeconds, verifyChallenge } from './otp'
import { assertStrongPassword, hashPassword } from './password'
import { normaliseMobile } from './phone'
import { enforce, recordEvent } from './rateLimit'
import { readCookie, type ReqInfo } from './request'
import { type CookieJar, createSession } from './sessions'
import { createStaffUser, deleteUser, emailTaken, isValidEmail, normaliseEmail, setPasswordHash } from './users'

type Registration = {
  id: string
  purpose: 'owner_setup' | 'invite'
  invitation_id: string | null
  full_name: string
  email: string
  mobile_e164: string
  password_hash: string
  role: Role
  business_name: string | null
}

/** Only these fields may be sent. Anything else (role, status, verified flags…) is rejected outright. */
const ALLOWED_FIELDS = new Set(['token', 'fullName', 'email', 'countryCode', 'mobile', 'password', 'businessName'])

function assertOnlyAllowed(body: Record<string, unknown>, kind: 'owner' | 'invite') {
  // Only the Super Admin names the business; invited people can't change it.
  const extra = Object.keys(body).filter((k) => !ALLOWED_FIELDS.has(k) || (kind === 'invite' && k === 'businessName'))
  if (extra.length) {
    throw new AuthError(`These fields can't be set during registration: ${extra.join(', ')}.`, 400, 'forbidden_fields', { fields: extra })
  }
}

export function validName(name: unknown): string {
  if (typeof name !== 'string') throw new AuthError('Enter your full name.')
  const n = name.trim().replace(/\s+/g, ' ')
  if (n.length < 2 || n.length > 100) throw new AuthError('Enter your full name (2–100 characters).')
  return n
}

function validBusinessName(name: unknown): string {
  if (typeof name !== 'string') throw new AuthError('Enter your business name.', 400, 'business_name_invalid')
  const n = name.trim().replace(/\s+/g, ' ')
  if (n.length < 2 || n.length > 80) throw new AuthError('Enter your business name (2–80 characters).', 400, 'business_name_invalid')
  return n
}

export function validEmail(email: unknown): string {
  if (typeof email !== 'string') throw new AuthError('Enter your email address.')
  const e = normaliseEmail(email)
  if (!isValidEmail(e)) throw new AuthError('Enter a valid email address.')
  return e
}

/* ---------------- Owner setup tokens (created by the local CLI) ---------------- */

/**
 * Which screen the site opens on. Until the Super Admin exists (no users at all and setup not
 * completed) it is "register"; afterwards only "login" (with forgot password) is offered.
 */
export async function authEntry(): Promise<'register' | 'login'> {
  const { rows } = await q<{ users: number; activated: boolean | null }>(
    `SELECT (SELECT count(*) FROM users)::int AS users, (SELECT activated_at IS NOT NULL FROM ich_auth_setup WHERE id = 1) AS activated`,
  )
  return rows[0].users === 0 && !rows[0].activated ? 'register' : 'login'
}

export async function ownerSetupState() {
  const { rows } = await q<{ activated_at: Date | null; owner_user_id: number | null; claimed_at: Date | null }>(
    `SELECT activated_at, owner_user_id, claimed_at FROM ich_auth_setup WHERE id = 1`,
  )
  const { rows: owners } = await q<{ n: string }>(`SELECT count(*)::text AS n FROM users WHERE role = 'owner' AND status = 'active'`)
  return { ...rows[0], activeOwners: Number(owners[0].n) }
}

export async function checkSetupToken(token: unknown): Promise<{ ok: boolean; reason?: string }> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return { ok: false, reason: 'invalid' }
  const state = await ownerSetupState()
  if (state.activated_at || state.activeOwners > 0) return { ok: false, reason: 'owner_exists' }
  const { rows } = await q(`SELECT 1 FROM ich_auth_setup_tokens WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()`, [sha256(token)])
  return rows[0] ? { ok: true } : { ok: false, reason: 'invalid_or_expired' }
}

/* ---------------- Invitations ---------------- */

export async function checkInviteToken(token: unknown) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null
  const { rows } = await q<{ id: string; email: string; role: Role; expires_at: Date }>(
    `SELECT id, email, role, expires_at FROM ich_auth_invitations
      WHERE token_hash = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
    [sha256(token)],
  )
  return rows[0] ?? null
}

/* ---------------- Step 1: registration form ---------------- */

export async function startRegistration(args: {
  kind: 'owner' | 'invite'
  body: Record<string, unknown>
  info: ReqInfo
  jar: CookieJar
}) {
  const { kind, body, info, jar } = args
  assertOnlyAllowed(body, kind)
  await enforce('register_ip', info.ip, 10, 3_600_000, 'Too many sign-up attempts from this network. Try again later.')
  await recordEvent('register_ip', info.ip)

  const fullName = validName(body.fullName)
  const mobile = normaliseMobile(body.countryCode, body.mobile)

  let email: string
  let role: Role
  let invitationId: string | null = null
  let setupTokenId: string | null = null

  let businessName = ''
  const withKey = typeof body.token === 'string' && body.token !== ''
  if (kind === 'owner') {
    businessName = validBusinessName(body.businessName)
    email = validEmail(body.email)
    // No setup key needed: on a fresh install the first person to register becomes the Super Admin.
    // (A key from "pnpm auth:owner-setup" is still accepted, e.g. for owner recovery.)
    const check = withKey ? await checkSetupToken(body.token) : (await authEntry()) === 'register' ? { ok: true } : { ok: false, reason: 'owner_exists' }
    if (!check.ok) {
      await audit({ event: 'owner_setup.link_rejected', outcome: 'failure', email, ...info, details: { reason: check.reason ?? 'invalid' } })
      throw new AuthError(
        check.reason === 'owner_exists'
          ? 'Registration is closed: this site already has a Super Admin. Sign in, or ask them for an invitation.'
          : 'This setup key is invalid, expired or already used.',
        403,
        check.reason === 'owner_exists' ? 'registration_closed' : 'setup_link_invalid',
      )
    }
    role = 'owner'
  } else {
    const invite = await checkInviteToken(body.token)
    if (!invite) {
      await audit({ event: 'invitation.rejected', outcome: 'failure', ...info, details: { reason: 'invalid_or_expired' } })
      throw new AuthError('This invitation is invalid, expired or already used. Ask for a new invitation.', 403, 'invite_invalid')
    }
    email = invite.email
    if (body.email !== undefined && normaliseEmail(String(body.email)) !== email) {
      throw new AuthError('This invitation is for a different email address.', 400, 'invite_email_mismatch')
    }
    role = invite.role
    invitationId = invite.id
  }

  const password = await assertStrongPassword(body.password, [fullName, email, email.split('@')[0], ...(businessName ? [businessName, businessName.replace(/\s+/g, '')] : [])])
  if (await emailTaken(email)) throw new AuthError('An account with this email already exists. Sign in instead.', 409, 'email_taken')

  if (kind === 'owner' && withKey) {
    // Single use: claim the link now. A concurrent request with the same link gets nothing.
    const { rows } = await q<{ id: string }>(
      `UPDATE ich_auth_setup_tokens SET used_at = now()
        WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING id`,
      [sha256(String(body.token))],
    )
    if (!rows[0]) throw new AuthError('This setup link has already been used. Run the setup command again.', 403, 'setup_link_invalid')
    setupTokenId = rows[0].id
  }

  // Any earlier unfinished registration for the same email (or invitation) is abandoned.
  await q(
    `UPDATE ich_auth_registrations SET status = 'abandoned', updated_at = now()
      WHERE status = 'pending_email' AND (lower(email) = lower($1) OR ($2::uuid IS NOT NULL AND invitation_id = $2::uuid))`,
    [email, invitationId],
  )

  const regToken = randomToken()
  const { rows } = await q<{ id: string }>(
    `INSERT INTO ich_auth_registrations
       (purpose, setup_token_id, invitation_id, full_name, email, mobile_e164, password_hash, role, token_hash, expires_at, ip, business_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + ($10::bigint * interval '1 millisecond'), $11, $12)
     RETURNING id`,
    [
      kind === 'owner' ? 'owner_setup' : 'invite',
      setupTokenId,
      invitationId,
      fullName,
      email,
      mobile,
      await hashPassword(password),
      role,
      sha256(regToken),
      AUTH.registrationTtlMs,
      info.ip,
      kind === 'owner' ? businessName : null,
    ],
  )
  const registrationId = rows[0].id
  jar.set(COOKIES.registration, regToken, AUTH.registrationTtlMs)
  await audit({ event: 'registration.started', outcome: 'info', email, ...info, details: { kind, role } })

  const sent = await issueChallenge({ purpose: 'registration_email', subject: { registrationId }, email, info })
  return { next: '/auth/verify-email', email, ...sent }
}

/* ---------------- Step 2: email verification ---------------- */

export async function getRegistration(headers: Headers): Promise<Registration | null> {
  const token = readCookie(headers, COOKIES.registration)
  if (!token || token.length > 100) return null
  const { rows } = await q<Registration>(
    `SELECT id, purpose, invitation_id, full_name, email, mobile_e164, password_hash, role, business_name
       FROM ich_auth_registrations
      WHERE token_hash = $1 AND status = 'pending_email' AND expires_at > now()`,
    [sha256(token)],
  )
  return rows[0] ?? null
}

async function requireRegistration(headers: Headers) {
  const reg = await getRegistration(headers)
  if (!reg) throw new AuthError('Your sign-up session has expired. Start again from your setup or invitation link.', 401, 'no_registration')
  return reg
}

export async function registrationStatus(headers: Headers) {
  const reg = await requireRegistration(headers)
  return {
    email: reg.email,
    canChangeEmail: reg.purpose === 'owner_setup',
    resendInSeconds: await resendWaitSeconds('registration_email', { registrationId: reg.id }),
  }
}

export async function resendRegistrationCode(headers: Headers, info: ReqInfo) {
  const reg = await requireRegistration(headers)
  return issueChallenge({ purpose: 'registration_email', subject: { registrationId: reg.id }, email: reg.email, info })
}

/** Fix a typo in the email. The old code stops working; invitations stay bound to their address. */
export async function changeRegistrationEmail(headers: Headers, newEmail: unknown, info: ReqInfo) {
  const reg = await requireRegistration(headers)
  if (reg.purpose !== 'owner_setup') throw new AuthError('Invitations are tied to the invited email address.', 400, 'invite_email_locked')
  const email = validEmail(newEmail)
  if (email === reg.email) throw new AuthError('That is already the email on this sign-up.')
  if (await emailTaken(email)) throw new AuthError('An account with this email already exists.', 409, 'email_taken')

  // Respect the resend cooldown so changing the email can't be used to bypass it.
  const wait = await resendWaitSeconds('registration_email', { registrationId: reg.id })
  if (wait > 0) throw new AuthError(`Please wait ${wait} seconds before requesting another code.`, 429, 'rate_limited', { retryAfterSeconds: wait })

  await q(`UPDATE ich_auth_registrations SET email = $2, updated_at = now() WHERE id = $1`, [reg.id, email])
  await q(
    `UPDATE ich_auth_challenges SET superseded_at = now() WHERE registration_id = $1 AND consumed_at IS NULL AND superseded_at IS NULL`,
    [reg.id],
  )
  await audit({ event: 'registration.email_changed', outcome: 'info', email, ...info })
  const sent = await issueChallenge({ purpose: 'registration_email', subject: { registrationId: reg.id }, email, info })
  return { email, ...sent }
}

/**
 * Verify the emailed code and turn the pending registration into a CMS user with status pending_mfa.
 * The first owner is claimed under a row lock on ich_auth_setup, so two concurrent setups can never
 * both produce an owner.
 */
export async function verifyRegistrationEmail(headers: Headers, code: unknown, info: ReqInfo, jar: CookieJar) {
  const reg = await requireRegistration(headers)
  await verifyChallenge({ purpose: 'registration_email', subject: { registrationId: reg.id }, email: reg.email, code, info })

  if (await emailTaken(reg.email)) throw new AuthError('An account with this email already exists. Sign in instead.', 409, 'email_taken')

  let userId: number
  if (reg.purpose === 'owner_setup') {
    userId = await tx(async (db) => {
      const { rows } = await db.query<{ activated_at: Date | null; owner_user_id: number | null; claimed_at: Date | null }>(
        `SELECT activated_at, owner_user_id, claimed_at FROM ich_auth_setup WHERE id = 1 FOR UPDATE`,
      )
      const s = rows[0]
      const { rows: owners } = await db.query<{ n: string }>(`SELECT count(*)::text AS n FROM users WHERE role = 'owner'`)
      if (s.activated_at || s.owner_user_id || Number(owners[0].n) > 0) {
        await audit({ event: 'owner_setup.claim_rejected', outcome: 'failure', email: reg.email, ...info })
        throw new AuthError('Another owner setup has already completed this step. Ask the owner for an invitation.', 409, 'owner_claimed')
      }
      const id = await createStaffUser({ name: reg.full_name, email: reg.email, mobile: reg.mobile_e164, role: 'owner' })
      try {
        await setPasswordHash(id, reg.password_hash, db)
        await db.query(`UPDATE ich_auth_setup SET owner_user_id = $1, claimed_at = now() WHERE id = 1`, [id])
      } catch (error) {
        await deleteUser(id).catch(() => undefined)
        throw error
      }
      return id
    })
    // Only the person who actually became Super Admin names the business (changeable later in Site Settings).
    if (reg.business_name) {
      const { getPayloadClient } = await import('@/lib/payload')
      const payload = await getPayloadClient()
      await payload.updateGlobal({ slug: 'site-settings', data: { siteName: reg.business_name }, overrideAccess: true })
    }
  } else {
    userId = await tx(async (db) => {
      const { rows } = await db.query<{ role: Role }>(
        `UPDATE ich_auth_invitations SET accepted_at = now()
          WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING role`,
        [reg.invitation_id],
      )
      if (!rows[0]) throw new AuthError('This invitation is no longer valid. Ask for a new one.', 409, 'invite_invalid')
      const id = await createStaffUser({ name: reg.full_name, email: reg.email, mobile: reg.mobile_e164, role: rows[0].role })
      try {
        await setPasswordHash(id, reg.password_hash, db)
        await db.query(`UPDATE ich_auth_invitations SET accepted_user_id = $2 WHERE id = $1`, [reg.invitation_id, id])
      } catch (error) {
        await deleteUser(id).catch(() => undefined)
        throw error
      }
      return id
    })
    await audit({ event: 'invitation.accepted', outcome: 'success', email: reg.email, subjectUserId: userId, ...info, details: { role: reg.role } })
  }

  await q(
    `UPDATE ich_auth_registrations SET status = 'completed', user_id = $2, password_hash = '', updated_at = now() WHERE id = $1`,
    [reg.id, userId],
  )
  // Rotate: the registration cookie is replaced by a fresh enrolment-only session.
  jar.clear(COOKIES.registration)
  await createSession(jar, userId, 'enrol', info)
  return { next: '/auth/mfa/setup' }
}
