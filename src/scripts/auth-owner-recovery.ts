/**
 * Local-only owner recovery, for an owner who has lost every second factor (authenticator app,
 * passkeys AND recovery codes). Requires shell + .env access to this machine.
 *
 *   pnpm auth:owner-recovery --email owner@example.com
 *
 * Effect: removes that owner's TOTP, passkeys and recovery codes and signs out all their sessions.
 * Status, role and password are unchanged. With no second factor, sign-in only opens an enrolment
 * session, so they must set up a new authenticator or passkey (and get new recovery codes) before
 * reaching the dashboard. The account is deliberately NOT set to pending_mfa, which the abandoned
 * sign-up cleanup would delete after 24 hours. (Forgot the password too? Use
 * "Forgot password" on /auth/login first; it emails a code.)
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { audit } from '@/auth/audit'
import { q } from '@/auth/db'
import { revokeAllForUser } from '@/auth/sessions'
import { findUserByEmail, normaliseEmail } from '@/auth/users'
import { writeSync } from 'node:fs'

// Synchronous writes: piped output must not be lost when the process exits.
const out = (s: string) => writeSync(1, `${s}\n`)
const err = (s: string) => writeSync(2, `${s}\n`)


const idx = process.argv.indexOf('--email')
const email = idx > -1 ? normaliseEmail(process.argv[idx + 1] ?? '') : ''
const payload = await getPayload({ config })

try {
  const user = email ? await findUserByEmail(email) : null
  if (!user || user.role !== 'owner') {
    err('\nUsage: pnpm auth:owner-recovery --email <owner email>   (the account must be an owner)\n')
    process.exitCode = 1
  } else {
    await q(`DELETE FROM ich_auth_totp WHERE user_id = $1`, [user.id])
    await q(`DELETE FROM ich_auth_passkeys WHERE user_id = $1`, [user.id])
    await q(`DELETE FROM ich_auth_recovery_codes WHERE user_id = $1`, [user.id])
    const revoked = await revokeAllForUser(user.id, 'owner_recovery_cli')
    await audit({ event: 'mfa.reset_by_cli', outcome: 'success', subjectUserId: user.id, email: user.email, details: { sessionsRevoked: revoked } })
    out(`\nSecond factors removed for ${user.email}; ${revoked} session(s) signed out.`)
    out('Sign in at /auth/login with the existing password, then set up a new authenticator or passkey.')
    out('Note: this account stays an owner; it cannot reach the dashboard until MFA is set up again.\n')
  }
} finally {
  await payload.destroy()
}
// `payload run` would otherwise exit 0; keep the real status for scripts and CI.
process.exit(typeof process.exitCode === 'number' ? process.exitCode : 0)
