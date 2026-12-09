/** pnpm auth:cleanup: expire abandoned sign-ups and prune old auth rows. Safe to run any time. */
import config from '@payload-config'
import { getPayload } from 'payload'

import { cleanupAbandoned } from '@/auth/cleanup'
import { writeSync } from 'node:fs'

// Synchronous writes: piped output must not be lost when the process exits.
const out = (s: string) => writeSync(1, `${s}\n`)
const err = (s: string) => writeSync(2, `${s}\n`)


const payload = await getPayload({ config })
try {
  out(JSON.stringify(await cleanupAbandoned({ force: true })))
} finally {
  await payload.destroy()
}
// `payload run` would otherwise exit 0; keep the real status for scripts and CI.
process.exit(typeof process.exitCode === 'number' ? process.exitCode : 0)
