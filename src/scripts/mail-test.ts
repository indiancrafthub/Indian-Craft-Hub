/**
 * Checks the SMTP settings in .env and sends one test email.
 *   pnpm mail:test you@example.com
 */
import { writeSync } from 'node:fs'

import { getTransport, sendMail } from '../auth/mail'

const out = (s: string) => writeSync(1, `${s}\n`)
const to = process.argv.slice(2).find((a) => a.includes('@'))

if (!to) {
  out('Usage: pnpm mail:test you@example.com')
  process.exitCode = 1
} else {
  out(`SMTP: ${process.env.SMTP_HOST}:${process.env.SMTP_PORT} (secure=${process.env.SMTP_SECURE}) as ${process.env.SMTP_USER || '(no login)'}`)
  try {
    await getTransport().verify()
    out('Connection and login: OK')
    const r = await sendMail(to, 'Test email from {brand}', 'This is a test email. If you can read it, verification codes will reach your inbox too.')
    out(r.ok ? `Test email sent to ${to}. Check the inbox (and the Spam folder).` : 'Login worked, but sending failed. See the error above.')
    if (!r.ok) process.exitCode = 1
  } catch (error) {
    const msg = (error as Error).message
    out(`FAILED: ${msg}`)
    if (/535|Username and Password not accepted|BadCredentials/i.test(msg)) {
      out('Gmail rejected the login: SMTP_PASS must be a Gmail App password (16 letters), and SMTP_USER the same Gmail address.')
    } else if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND/i.test(msg)) {
      out('Could not reach the mail server: check SMTP_HOST / SMTP_PORT and your internet connection or firewall.')
    }
    process.exitCode = 1
  }
}
process.exit(process.exitCode ?? 0)
