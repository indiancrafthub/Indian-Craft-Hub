import { SERVER_URL } from '@/lib/env'

import { audit } from './audit'
import { ASSIGNABLE_ROLES, AUTH, ROLE_LABELS, ROLES, type Role } from './config'
import { randomToken, sha256 } from './crypto'
import { q, tx } from './db'
import { AuthError } from './errors'
import { type Ctx, requireRecentReauth, requireSession } from './flows'
import { sendMail } from './mail'
import { enforce, recordEvent } from './rateLimit'
import { revokeAllForUser, rotateSession } from './sessions'
import { findUserByEmail, findUserById, isValidEmail, normaliseEmail } from './users'

const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as readonly string[]).includes(r)

async function requireManager(ctx: Ctx) {
  const { session, user } = await requireSession(ctx.headers, ['full'])
  if (user.status !== 'active' || user.role !== 'owner') {
    throw new AuthError('Only the Super Admin can manage team access.', 403, 'forbidden')
  }
  return { session, user }
}

/** Can `actor` manage someone whose role is `targetRole` (and give them `newRole`)? */
function canManage(actorRole: Role, targetRole: Role, newRole?: Role) {
  const allowed = ASSIGNABLE_ROLES[actorRole]
  return allowed.includes(targetRole) && (newRole === undefined || allowed.includes(newRole))
}

export async function listStaff(ctx: Ctx) {
  const { user } = await requireManager(ctx)
  const { rows: users } = await q(
    `SELECT id, name, email, role::text AS role, status::text AS status, mobile, created_at FROM users ORDER BY created_at`,
  )
  const { rows: invites } = await q(
    `SELECT i.id, i.email, i.role, i.created_at, i.expires_at, u.name AS invited_by
       FROM ich_auth_invitations i LEFT JOIN users u ON u.id = i.invited_by
      WHERE i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
      ORDER BY i.created_at DESC`,
  )
  const { getBrand } = await import('@/lib/brand')
  const defaultRole = (await getBrand()).defaultRole
  return { me: { id: user.id, role: user.role }, assignable: ASSIGNABLE_ROLES[user.role], defaultRole, users, invites }
}

export async function createInvitation(ctx: Ctx, body: Record<string, unknown>) {
  const { user } = await requireManager(ctx)
  const email = typeof body.email === 'string' ? normaliseEmail(body.email) : ''
  if (!isValidEmail(email)) throw new AuthError('Enter a valid email address.')
  if (!isRole(body.role) || !ASSIGNABLE_ROLES[user.role].includes(body.role)) {
    await audit({ event: 'role.change_rejected', outcome: 'failure', actorId: user.id, email, ...ctx.info, details: { attempted: String(body.role), via: 'invitation' } })
    throw new AuthError(`As ${ROLE_LABELS[user.role]} you can invite: ${ASSIGNABLE_ROLES[user.role].map((r) => ROLE_LABELS[r]).join(', ')}.`, 403, 'role_not_allowed')
  }
  if (await findUserByEmail(email)) throw new AuthError('Someone with that email already has an account.', 409, 'email_taken')
  await enforce('invite_user', String(user.id), 20, 3_600_000, 'Too many invitations sent. Try again later.')
  await recordEvent('invite_user', String(user.id))

  // One open invitation per email: the newest replaces older ones.
  await q(`UPDATE ich_auth_invitations SET revoked_at = now() WHERE lower(email) = lower($1) AND accepted_at IS NULL AND revoked_at IS NULL`, [email])
  const token = randomToken()
  const { rows } = await q<{ id: string }>(
    `INSERT INTO ich_auth_invitations (email, role, token_hash, invited_by, expires_at)
     VALUES ($1, $2, $3, $4, now() + ($5::bigint * interval '1 millisecond')) RETURNING id`,
    [email, body.role, sha256(token), user.id, AUTH.inviteTtlMs],
  )
  const link = `${SERVER_URL}/auth/invite#t=${token}`
  const mail = await sendMail(
    email,
    `You're invited to join {brand} as ${ROLE_LABELS[body.role]}`,
    `${user.name} invited you to join {brand} as ${ROLE_LABELS[body.role]}.\n\nAccept the invitation (valid for 72 hours, single use):\n${link}\n\nYou'll confirm your email and set up two-step verification. If you weren't expecting this, ignore this email.`,
  )
  await audit({ event: 'invitation.created', outcome: mail.ok ? 'success' : 'failure', actorId: user.id, email, ...ctx.info, details: { role: body.role, delivered: mail.ok } })
  // The link is returned to the inviter too, so a mail outage doesn't block onboarding.
  return { id: rows[0].id, delivered: mail.ok, link }
}

export async function revokeInvitation(ctx: Ctx, body: Record<string, unknown>) {
  const { user } = await requireManager(ctx)
  const { rows } = await q<{ email: string; role: Role }>(
    `SELECT email, role FROM ich_auth_invitations WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL`,
    [String(body.id ?? '')],
  )
  if (!rows[0]) throw new AuthError('Invitation not found.', 404, 'not_found')
  if (!ASSIGNABLE_ROLES[user.role].includes(rows[0].role)) throw new AuthError('You cannot revoke that invitation.', 403, 'forbidden')
  await q(`UPDATE ich_auth_invitations SET revoked_at = now() WHERE id = $1`, [String(body.id)])
  await audit({ event: 'invitation.revoked', outcome: 'success', actorId: user.id, email: rows[0].email, ...ctx.info, details: { role: rows[0].role } })
  return { ok: true }
}

/**
 * Change a role. Needs recent re-authentication. The last active owner can never be demoted or
 * disabled: owners are row-locked inside the transaction so two concurrent demotions can't both pass.
 */
export async function changeRole(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await requireManager(ctx)
  requireRecentReauth(session)
  const targetId = Number(body.userId)
  const newRole = body.role
  const target = Number.isInteger(targetId) ? await findUserById(targetId) : null
  if (!target) throw new AuthError('User not found.', 404, 'not_found')
  if (!isRole(newRole) || !canManage(user.role, target.role, newRole)) {
    await audit({ event: 'role.change_rejected', outcome: 'failure', actorId: user.id, subjectUserId: target.id, ...ctx.info, details: { from: target.role, attempted: String(newRole) } })
    throw new AuthError('You are not allowed to make that role change.', 403, 'role_not_allowed')
  }
  if (newRole === target.role) return { ok: true, unchanged: true }

  await tx(async (db) => {
    const { rows: owners } = await db.query<{ id: number }>(`SELECT id FROM users WHERE role = 'owner' AND status = 'active' FOR UPDATE`)
    if (target.role === 'owner' && newRole !== 'owner' && owners.length <= 1 && owners.some((o) => o.id === target.id)) {
      throw new AuthError('You cannot remove the last active owner. Make someone else an owner first.', 409, 'last_owner')
    }
    await db.query(`UPDATE users SET role = $2, updated_at = now() WHERE id = $1`, [target.id, newRole])
  })

  // Privilege change: end the target's sessions; if it's me, rotate mine.
  if (target.id === user.id) {
    await revokeAllForUser(target.id, 'role_changed', session.id)
    await rotateSession(ctx.jar, session, user.id, 'full', ctx.info, { reauth: true })
  } else {
    await revokeAllForUser(target.id, 'role_changed')
  }
  await audit({ event: 'role.changed', outcome: 'success', actorId: user.id, subjectUserId: target.id, email: target.email, ...ctx.info, details: { from: target.role, to: newRole } })
  return { ok: true }
}

export async function setDisabled(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await requireManager(ctx)
  requireRecentReauth(session)
  const target = await findUserById(Number(body.userId))
  if (!target) throw new AuthError('User not found.', 404, 'not_found')
  const disable = body.disabled === true
  if (!canManage(user.role, target.role)) throw new AuthError('You are not allowed to change this account.', 403, 'forbidden')
  if (disable && target.id === user.id) throw new AuthError('You cannot disable your own account.', 400, 'self')

  await tx(async (db) => {
    const { rows: owners } = await db.query<{ id: number }>(`SELECT id FROM users WHERE role = 'owner' AND status = 'active' FOR UPDATE`)
    if (disable && target.role === 'owner' && owners.length <= 1) throw new AuthError('You cannot disable the last active owner.', 409, 'last_owner')
    // Re-enabling restores 'active' only for accounts that finished MFA enrolment.
    await db.query(
      `UPDATE users SET status = CASE WHEN $2 THEN 'disabled'::enum_users_status
                                    WHEN EXISTS (SELECT 1 FROM ich_auth_recovery_codes r WHERE r.user_id = users.id) THEN 'active'::enum_users_status
                                    ELSE 'pending_mfa'::enum_users_status END,
                        updated_at = now()
        WHERE id = $1`,
      [target.id, disable],
    )
  })
  await revokeAllForUser(target.id, disable ? 'disabled' : 'enabled')
  await audit({ event: disable ? 'user.disabled' : 'user.enabled', outcome: 'success', actorId: user.id, subjectUserId: target.id, email: target.email, ...ctx.info })
  return { ok: true }
}

/* ---------------- Create user directly (Super Admin): details + password, then an email code ---------------- */

const CREATE_TTL_MS = 30 * 60 * 1000

/**
 * Step 1: the Super Admin enters the person's details, role and a password that meets the rules.
 * A 6-digit code is emailed to the new address; nothing is created until it is confirmed (step 2),
 * so the email address is proven to belong to that person.
 */
export async function createUserStart(ctx: Ctx, body: Record<string, unknown>) {
  const { session, user } = await requireManager(ctx)
  requireRecentReauth(session)
  const { validEmail, validName } = await import('./registration')
  const { normaliseMobile } = await import('./phone')
  const { assertStrongPassword, hashPassword } = await import('./password')
  const { issueChallenge } = await import('./otp')

  const fullName = validName(body.fullName)
  const email = validEmail(body.email)
  const mobile = normaliseMobile(body.countryCode, body.mobile)
  if (!isRole(body.role) || !ASSIGNABLE_ROLES[user.role].includes(body.role)) {
    throw new AuthError('Choose a valid role.', 403, 'role_not_allowed')
  }
  const role = body.role
  const password = await assertStrongPassword(body.password, [fullName, email, email.split('@')[0]])
  if (await findUserByEmail(email)) throw new AuthError('Someone with that email already has an account.', 409, 'email_taken')
  await enforce('invite_user', String(user.id), 20, 3_600_000, 'Too many new users in a short time. Try again later.')
  await recordEvent('invite_user', String(user.id))

  // An internal, short-lived invitation records who created the account and which role it gets.
  await q(`UPDATE ich_auth_invitations SET revoked_at = now() WHERE lower(email) = lower($1) AND accepted_at IS NULL AND revoked_at IS NULL`, [email])
  const { rows: inv } = await q<{ id: string }>(
    `INSERT INTO ich_auth_invitations (email, role, token_hash, invited_by, expires_at)
     VALUES ($1, $2, $3, $4, now() + ($5::bigint * interval '1 millisecond')) RETURNING id`,
    [email, role, sha256(randomToken()), user.id, CREATE_TTL_MS],
  )
  const { rows } = await q<{ id: string }>(
    `INSERT INTO ich_auth_registrations
       (purpose, invitation_id, full_name, email, mobile_e164, password_hash, role, token_hash, expires_at, ip)
     VALUES ('invite', $1, $2, $3, $4, $5, $6, $7, now() + ($8::bigint * interval '1 millisecond'), $9) RETURNING id`,
    [inv[0].id, fullName, email, mobile, await hashPassword(password), role, sha256(randomToken()), CREATE_TTL_MS, ctx.info.ip],
  )
  const registrationId = rows[0].id
  await audit({ event: 'user.create_started', outcome: 'info', actorId: user.id, email, ...ctx.info, details: { role } })
  const sent = await issueChallenge({ purpose: 'registration_email', subject: { registrationId }, email, info: ctx.info })
  return { registrationId, email, ...sent }
}

async function pendingCreate(registrationId: unknown, ownerId: number) {
  const { rows } = await q<{ id: string; invitation_id: string; full_name: string; email: string; mobile_e164: string; password_hash: string; role: Role }>(
    `SELECT r.id, r.invitation_id, r.full_name, r.email, r.mobile_e164, r.password_hash, r.role
       FROM ich_auth_registrations r JOIN ich_auth_invitations i ON i.id = r.invitation_id
      WHERE r.id = $1::uuid AND r.status = 'pending_email' AND r.expires_at > now() AND i.invited_by = $2`,
    [String(registrationId ?? '00000000-0000-0000-0000-000000000000'), ownerId],
  )
  if (!rows[0]) throw new AuthError('This sign-up has expired. Start again.', 410, 'create_expired')
  return rows[0]
}

export async function createUserResend(ctx: Ctx, body: Record<string, unknown>) {
  const { user } = await requireManager(ctx)
  const reg = await pendingCreate(body.registrationId, user.id)
  const { issueChallenge } = await import('./otp')
  return issueChallenge({ purpose: 'registration_email', subject: { registrationId: reg.id }, email: reg.email, info: ctx.info })
}

/** Step 2: the code from the new person's inbox. Creates the account; they set up two-step sign-in at first sign-in. */
export async function createUserVerify(ctx: Ctx, body: Record<string, unknown>) {
  const { user } = await requireManager(ctx)
  const reg = await pendingCreate(body.registrationId, user.id)
  const { verifyChallenge } = await import('./otp')
  const { createStaffUser, deleteUser, setPasswordHash } = await import('./users')
  await verifyChallenge({ purpose: 'registration_email', subject: { registrationId: reg.id }, email: reg.email, code: body.code, info: ctx.info })
  if (await findUserByEmail(reg.email)) throw new AuthError('Someone with that email already has an account.', 409, 'email_taken')

  const userId = await tx(async (db) => {
    const { rows } = await db.query<{ role: Role }>(
      `UPDATE ich_auth_invitations SET accepted_at = now()
        WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING role`,
      [reg.invitation_id],
    )
    if (!rows[0]) throw new AuthError('This sign-up has expired. Start again.', 410, 'create_expired')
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
  await q(`UPDATE ich_auth_registrations SET status = 'completed', user_id = $2, password_hash = '', updated_at = now() WHERE id = $1`, [reg.id, userId])
  await audit({ event: 'user.created', outcome: 'success', actorId: user.id, subjectUserId: userId, email: reg.email, ...ctx.info, details: { role: reg.role } })
  return { ok: true, userId, email: reg.email, role: reg.role }
}
