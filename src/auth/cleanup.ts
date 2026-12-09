import { audit } from './audit'
import { AUTH } from './config'
import { q } from './db'
import { pruneRateEvents } from './rateLimit'
import { deleteUser } from './users'

let lastRun = 0

/**
 * Expire abandoned sign-ups and stale auth rows.
 * - pending registrations past their expiry → 'abandoned'
 * - accounts that verified email but never finished MFA within 24h → deleted, and the first-owner
 *   claim is released so a fresh setup link can be used
 * Runs from the CLI and opportunistically (at most once a minute) from sign-up and login requests.
 */
export async function cleanupAbandoned(opts: { force?: boolean } = {}) {
  if (!opts.force && Date.now() - lastRun < 60_000) return { skipped: true }
  lastRun = Date.now()

  const { rowCount: abandoned } = await q(
    `UPDATE ich_auth_registrations SET status = 'abandoned', password_hash = '', updated_at = now()
      WHERE status = 'pending_email' AND expires_at <= now()`,
  )
  // Don't keep password hashes for registrations that will never complete.
  await q(`UPDATE ich_auth_registrations SET password_hash = '' WHERE status = 'abandoned' AND password_hash <> ''`)

  const { rows: stale } = await q<{ id: number; email: string; role: string }>(
    `SELECT id, email, role::text AS role FROM users
      WHERE status = 'pending_mfa' AND created_at <= now() - ($1::bigint * interval '1 millisecond')
        AND NOT EXISTS (SELECT 1 FROM ich_auth_recovery_codes r WHERE r.user_id = users.id)`,
    [AUTH.pendingMfaTtlMs],
  )
  for (const u of stale) {
    await q(`UPDATE ich_auth_setup SET owner_user_id = NULL, claimed_at = NULL WHERE id = 1 AND owner_user_id = $1 AND activated_at IS NULL`, [u.id])
    await deleteUser(u.id)
    await audit({ event: 'registration.abandoned', outcome: 'info', email: u.email, details: { role: u.role, stage: 'mfa_enrolment' } })
  }

  await q(`DELETE FROM ich_auth_sessions WHERE (revoked_at IS NOT NULL OR expires_at < now()) AND created_at < now() - interval '7 days'`)
  await q(`DELETE FROM ich_auth_challenges WHERE created_at < now() - interval '1 day'`)
  await q(`DELETE FROM ich_auth_webauthn_challenges WHERE created_at < now() - interval '1 hour'`)
  await q(`DELETE FROM ich_auth_totp WHERE confirmed_at IS NULL AND created_at < now() - interval '1 day'`)
  await pruneRateEvents()
  return { abandonedRegistrations: abandoned ?? 0, removedPendingAccounts: stale.length }
}
