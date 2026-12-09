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
  if (user.status !== 'active' || (user.role !== 'owner' && user.role !== 'admin')) {
    throw new AuthError('Only owners and admins can manage staff.', 403, 'forbidden')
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
  return { me: { id: user.id, role: user.role }, assignable: ASSIGNABLE_ROLES[user.role], users, invites }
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
    `You're invited to Indian Craft Hub as ${ROLE_LABELS[body.role]}`,
    `${user.name} invited you to join the Indian Craft Hub CMS as ${ROLE_LABELS[body.role]}.\n\nAccept the invitation (valid for 72 hours, single use):\n${link}\n\nYou'll confirm your email and set up two-step verification. If you weren't expecting this, ignore this email.`,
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
