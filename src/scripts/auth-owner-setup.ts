/**
 * Local-only: create a short-lived (30 min), single-use link for registering the first owner.
 *
 *   pnpm auth:owner-setup              print a new link (invalidates any older unused link)
 *   pnpm auth:owner-setup --restart    also discard an unfinished owner sign-up (verified email, no MFA yet)
 *
 * Refuses once an owner exists. Only someone with shell + .env access to this machine can run it,
 * which is what makes it a safe way to bootstrap the first account.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { audit } from '@/auth/audit'
import { cleanupAbandoned } from '@/auth/cleanup'
import { AUTH } from '@/auth/config'
import { randomToken, sha256 } from '@/auth/crypto'
import { q } from '@/auth/db'
import { deleteUser } from '@/auth/users'
import { SERVER_URL } from '@/lib/env'
import { writeSync } from 'node:fs'

// Synchronous writes: piped output must not be lost when the process exits.
const out = (s: string) => writeSync(1, `${s}\n`)
const err = (s: string) => writeSync(2, `${s}\n`)


const restart = process.argv.includes('--restart')
const payload = await getPayload({ config })

try {
  await cleanupAbandoned({ force: true })
  const { rows } = await q<{ activated_at: Date | null; owner_user_id: number | null; claimed_at: Date | null }>(
    `SELECT activated_at, owner_user_id, claimed_at FROM ich_auth_setup WHERE id = 1`,
  )
  const setup = rows[0]
  const { rows: owners } = await q<{ id: number; email: string; status: string }>(
    `SELECT id, email, status::text AS status FROM users WHERE role = 'owner'`,
  )
  const activeOwner = owners.find((o) => o.status === 'active')

  if (setup.activated_at || activeOwner) {
    await audit({ event: 'owner_setup.link_rejected', outcome: 'failure', details: { reason: 'owner_exists', via: 'cli' } })
    err('\nAn owner already exists, so no setup link was created.')
    err('The Super Admin adds people from Security → Users in the dashboard. For a locked-out owner, see "Owner recovery" in README.md.\n')
    process.exitCode = 1
  } else {
    if (setup.owner_user_id) {
      const pending = owners.find((o) => o.id === setup.owner_user_id)
      if (!restart) {
        err(`\nAn owner sign-up is in progress for ${pending?.email ?? 'an unknown account'} (email verified, MFA not set up yet).`)
        err('That person can finish by signing in at /auth/login with their password.')
        err('To discard it and start over, run:  pnpm auth:owner-setup --restart\n')
        process.exitCode = 1
      } else {
        await q(`UPDATE ich_auth_setup SET owner_user_id = NULL, claimed_at = NULL WHERE id = 1 AND activated_at IS NULL`)
        if (pending && pending.status === 'pending_mfa') await deleteUser(pending.id)
        await audit({ event: 'owner_setup.reset_by_cli', outcome: 'info', email: pending?.email, details: { reason: 'restart' } })
        out('Discarded the unfinished owner sign-up.')
      }
    }

    if (!process.exitCode) {
      // Only one live link at a time.
      await q(`UPDATE ich_auth_setup_tokens SET revoked_at = now() WHERE used_at IS NULL AND revoked_at IS NULL`)
      await q(`UPDATE ich_auth_registrations SET status = 'abandoned', password_hash = '' WHERE purpose = 'owner_setup' AND status = 'pending_email'`)
      const token = randomToken()
      await q(
        `INSERT INTO ich_auth_setup_tokens (token_hash, expires_at) VALUES ($1, now() + ($2::bigint * interval '1 millisecond'))`,
        [sha256(token), AUTH.setupLinkTtlMs],
      )
      await audit({ event: 'owner_setup.link_created', outcome: 'success', details: { via: 'cli', ttlMinutes: AUTH.setupLinkTtlMs / 60000 } })
      out('\nSuper Admin setup key (single use, expires in 30 minutes):\n')
      out(`  ${token}\n`)
      out('(Not needed on a fresh install: the Register screen works without a key.)')
      out('Open this link to register with it:\n')
      // The key is in the URL fragment, so it is never sent in request lines or written to server logs.
      out(`  ${SERVER_URL}/auth/register#t=${token}\n`)
    }
  }
} finally {
  await payload.destroy()
}
// `payload run` would otherwise exit 0; keep the real status for scripts and CI.
process.exit(typeof process.exitCode === 'number' ? process.exitCode : 0)
