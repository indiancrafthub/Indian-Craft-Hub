/**
 * Optional: create the first admin user from environment variables.
 *
 *   $env:SEED_ADMIN_EMAIL = "you@example.com"
 *   $env:SEED_ADMIN_PASSWORD = "<a strong password you choose>"
 *   pnpm seed:admin
 *
 * Does nothing if any user already exists (so it is safe to run again).
 * You can skip this entirely and create the first admin at http://localhost:3000/admin.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

const email = process.env.SEED_ADMIN_EMAIL
const password = process.env.SEED_ADMIN_PASSWORD
const name = process.env.SEED_ADMIN_NAME || 'Site Admin'

const payload = await getPayload({ config })

try {
  const existing = await payload.count({ collection: 'users', overrideAccess: true })
  if (existing.totalDocs > 0) {
    payload.logger.info(`seed:admin: ${existing.totalDocs} user(s) already exist, nothing to do.`)
  } else if (!email || !password) {
    payload.logger.error('seed:admin: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD first (see README).')
    process.exitCode = 1
  } else if (password.length < 12) {
    payload.logger.error('seed:admin: SEED_ADMIN_PASSWORD must be at least 12 characters.')
    process.exitCode = 1
  } else {
    await payload.create({
      collection: 'users',
      data: { email, password, name, role: 'admin' },
      overrideAccess: true,
    })
    payload.logger.info(`seed:admin: created admin user ${email}.`)
  }
} finally {
  await payload.destroy()
}
