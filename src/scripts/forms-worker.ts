/**
 * Background worker: sends queued form emails, retries failed SMTP attempts with backoff,
 * applies the entry retention period and sends queued IndexNow notifications (when enabled). Run it next to the web server:
 *
 *   pnpm forms:worker            (runs until stopped)
 *   pnpm forms:worker --once     (one pass, then exit)
 *
 * The web process also sends right after each submission, so the worker mainly matters for retries
 * (SMTP outages) and housekeeping. Several workers can run at once safely (rows are claimed with
 * FOR UPDATE SKIP LOCKED).
 */
import { applyRetention, processDueJobs } from '@/forms/jobs'
import { processPerfRuns, scheduleIfDue } from '@/perf/runner'
import { processIndexNow } from '@/site-pages/indexnow'
import { readFileSync } from 'node:fs'

const once = process.argv.includes('--once')
const POLL_MS = Number(process.env.FORMS_WORKER_POLL_MS || 10_000)
let stopping = false
let lastHousekeeping = 0

async function pass() {
  let sent = 0
  for (;;) {
    const n = await processDueJobs({ limit: 20 })
    sent += n
    if (n < 20) break
  }
  if (Date.now() - lastHousekeeping > 3_600_000) {
    lastHousekeeping = Date.now()
    const removed = await applyRetention()
    if (removed) console.log(`[forms-worker] retention: removed ${removed} old entr${removed === 1 ? 'y' : 'ies'}`)
  }
  if (sent) console.log(`[forms-worker] processed ${sent} email job${sent === 1 ? '' : 's'}`)
  // Optional IndexNow notifications for published/removed pages (off unless enabled in SEO & indexing).
  const ix = await processIndexNow()
  if (ix.sent || ix.failed || ix.retried) console.log(`[forms-worker] IndexNow: ${ix.sent} accepted, ${ix.retried} to retry, ${ix.failed} failed`)
  // Performance Centre: queued lab tests (one per pass) and the optional weekly baseline.
  if (process.env.PERF_WORKER !== 'off') {
    try {
      const routes = (JSON.parse(readFileSync('perf/routes.json', 'utf-8')) as { path: string }[]).map((r) => r.path)
      const scheduled = await scheduleIfDue(routes)
      if (scheduled) console.log(`[forms-worker] queued ${scheduled} scheduled performance test(s)`)
    } catch {
      /* no routes file: scheduling skipped */
    }
    const perf = await processPerfRuns(1)
    if (perf) console.log(`[forms-worker] ran ${perf} performance test(s)`)
  }
}

async function main() {
  console.log(`[forms-worker] started (SMTP ${process.env.SMTP_HOST || '127.0.0.1'}:${process.env.SMTP_PORT || 1025}, poll ${POLL_MS / 1000}s)`)
  for (;;) {
    try {
      await pass()
    } catch (error) {
      console.error(`[forms-worker] pass failed: ${(error as Error).message}`)
    }
    if (once || stopping) break
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
  process.exit(0)
}

process.on('SIGINT', () => (stopping = true))
process.on('SIGTERM', () => (stopping = true))
await main()
