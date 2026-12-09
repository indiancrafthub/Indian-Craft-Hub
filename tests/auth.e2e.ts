/**
 * End-to-end security tests for owner setup, email codes, MFA, sessions, invitations and permissions.
 *
 *   1. Start Mailpit:            pnpm mailpit
 *   2. Build and start the app:  pnpm build ; pnpm start
 *   3. Run:                      pnpm test:auth
 *
 * Talks to the running server over HTTP exactly like a browser would (cookies, Origin, CSRF header) and
 * reads emailed codes from Mailpit's API. The database is touched only to (a) simulate time passing
 * (backdate a cooldown, expire a code, age an abandoned account), (b) clear per-IP rate-limit counters
 * between phases (every request comes from 127.0.0.1) and (c) inspect stored secrets.
 *
 * Needs a fresh install (no real users). Everything it creates uses @example.test addresses and is
 * removed at the end, returning the site to "no owner yet".
 */
import config from '@payload-config'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Secret, TOTP } from 'otpauth'
import { getPayload } from 'payload'
import sharp from 'sharp'

import { cleanupAbandoned } from '@/auth/cleanup'
import { randomToken, sha256 } from '@/auth/crypto'
import { q } from '@/auth/db'

const BASE = (process.env.TEST_BASE_URL || process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '')
const MAILPIT = process.env.MAILPIT_URL || 'http://127.0.0.1:8025'
const ROOT = process.cwd()

const payload = await getPayload({ config })
const startedAt = new Date()

/* ------------------------------------------------------------------ reporting */

type Result = { section: string; name: string; ok: boolean; detail?: string }
const results: Result[] = []
let section = ''
const secretsSeen: string[] = [] // every OTP, password, token, TOTP seed and recovery code we handle

function phase(name: string) {
  section = name
  console.log(`\n== ${name}`)
}
function check(name: string, ok: boolean, detail?: unknown) {
  const d = detail === undefined ? undefined : typeof detail === 'string' ? detail.slice(0, 1500) : JSON.stringify(detail).slice(0, 300)
  results.push({ section, name, ok, detail: ok ? undefined : d })
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${ok || !d ? '' : `  -> ${d}`}`)
}
const keep = <T extends string>(s: T) => (secretsSeen.push(s), s)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/* ------------------------------------------------------------------ HTTP client with a cookie jar */

class Client {
  cookies = new Map<string, string>()
  setCookies: string[] = []
  csrf = ''
  constructor(public label: string) {}

  private store(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      this.setCookies.push(c)
      const pair = c.split(';')[0]
      const i = pair.indexOf('=')
      const name = pair.slice(0, i).trim()
      const value = pair.slice(i + 1)
      if (!value || /max-age=0/i.test(c)) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
  }

  async raw(path: string, init: RequestInit & { origin?: string | null } = {}) {
    const headers = new Headers(init.headers)
    if (this.cookies.size) headers.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '))
    if (init.origin !== null) headers.set('origin', init.origin ?? BASE)
    const go = () => fetch(BASE + path, { ...init, headers, redirect: 'manual' })
    // A pooled keep-alive socket may have been closed by the server while a synchronous CLI call blocked
    // this process; retry once on a fresh connection.
    const res = await go().catch((e: { cause?: { code?: string } }) => {
      if (e?.cause?.code === 'ECONNRESET' || e?.cause?.code === 'UND_ERR_SOCKET') return go()
      throw e
    })
    this.store(res)
    return res
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async call(action: string, body: Record<string, unknown> = {}, opts: { origin?: string; csrf?: string | null } = {}): Promise<{ status: number; data: any }> {
    if (!this.csrf) {
      const r = await this.raw('/auth/api/csrf', { origin: null })
      this.csrf = ((await r.json()) as { token: string }).token
    }
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (opts.csrf !== null) headers['x-ich-csrf'] = opts.csrf ?? this.csrf
    const res = await this.raw(`/auth/api/${action}`, { method: 'POST', headers, body: JSON.stringify(body), origin: opts.origin })
    return { status: res.status, data: await res.json().catch(() => ({})) }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async rest(method: string, path: string, body?: unknown, origin?: string): Promise<{ status: number; data: any; location: string | null }> {
    const res = await this.raw(path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      origin,
    })
    const text = await res.text()
    let data: unknown = text
    try {
      data = JSON.parse(text)
    } catch {
      /* html */
    }
    return { status: res.status, data, location: res.headers.get('location') }
  }

  async meUser() {
    const r = await this.rest('GET', '/api/users/me')
    return (r.data?.user ?? null) as { id: number; role: string; email: string } | null
  }

  clone(label: string) {
    const c = new Client(label)
    c.cookies = new Map(this.cookies)
    c.csrf = this.csrf
    return c
  }
}

/* ------------------------------------------------------------------ Mailpit */

const seenMail = new Set<string>()
type MailSummary = { ID: string; To: { Address: string }[]; Subject: string }

async function nextMail(to: string, timeoutMs = 10_000): Promise<{ subject: string; text: string }> {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=200`)).json()) as { messages: MailSummary[] }
    const mine = list.messages.filter((m) => m.To.some((t) => t.Address.toLowerCase() === to.toLowerCase()) && !seenMail.has(m.ID))
    if (mine.length) {
      mine.forEach((m) => seenMail.add(m.ID))
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${mine[0].ID}`)).json()) as { Text: string; Subject: string }
      return { subject: msg.Subject, text: msg.Text }
    }
    await sleep(250)
  }
  throw new Error(`No email arrived for ${to}`)
}
async function nextCode(to: string) {
  const { text } = await nextMail(to)
  const m = text.match(/\b(\d{6})\b/)
  if (!m) throw new Error(`No code in email to ${to}`)
  return keep(m[1])
}
async function markAllMailSeen() {
  const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=500`)).json()) as { messages: MailSummary[] }
  list.messages.forEach((m) => seenMail.add(m.ID))
}

/* ------------------------------------------------------------------ TOTP (with replay-safe step tracking) */

const lastStep = new Map<string, number>()
async function totp(secret: string, label = 'x') {
  const now = () => Math.floor(Date.now() / 30_000)
  let target = Math.max(now() - 1, (lastStep.get(secret) ?? -Infinity) + 1)
  if (target > now() + 1) {
    // Every allowed code in the ±1 window has been used: wait for the next 30-second step.
    await sleep((target - 1) * 30_000 - Date.now() + 200)
    target = Math.max(now() - 1, target)
  }
  lastStep.set(secret, target)
  const t = new TOTP({ label, algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) })
  return keep(t.generate({ timestamp: target * 30_000 + 1000 }))
}

/* ------------------------------------------------------------------ helpers */

/** Is this secret present? 6-digit codes must stand alone (not inside a UUID or longer number). */
const found = (hay: string, s: string) => (/^\d{6}$/.test(s) ? new RegExp(`(?<![0-9A-Za-z])${s}(?![0-9A-Za-z])`).test(hay) : hay.includes(s))
const pw = () => keep(`Qz7!${randomBytes(9).toString('base64url')}-${randomBytes(9).toString('base64url')}`)
const resetIpLimits = () =>
  q(`DELETE FROM ich_auth_rate_events WHERE bucket IN ('otp_send_ip','register_ip','otp_fail_ip','login_fail_ip','reset_ip','otp_send_email','otp_fail_subject','login_fail_account','mfa_fail_user','invite_user')`)
const skipCooldown = (email: string) =>
  q(`UPDATE ich_auth_challenges SET created_at = created_at - interval '61 seconds' WHERE lower(email) = lower($1)`, [email])

function runCli(script: string, ...args: string[]) {
  const r = spawnSync('pnpm', ['-s', script, ...args], { cwd: ROOT, shell: true, encoding: 'utf8', env: process.env })
  const out = `${r.stdout}\n${r.stderr}`
  return { code: r.status ?? 1, out, link: out.match(/\/auth\/register#t=([A-Za-z0-9_-]+)/)?.[1] }
}

const lexical = (text: string) => ({
  root: {
    type: 'root',
    version: 1,
    direction: null,
    format: '',
    indent: 0,
    children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }],
  },
})

/** Walk Payload's /api/access permissions (sanitised: `true` collapses whole subtrees). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function perm(obj: any, path: string[]): boolean {
  let cur = obj
  for (const key of path) {
    if (cur === true) return true
    if (!cur || typeof cur !== 'object') return false
    cur = cur[key]
  }
  return cur === true || cur?.permission === true
}

type Staff = { client: Client; email: string; password: string; secret: string; id: number; role: string }

async function enrolTotp(c: Client, email: string) {
  const start = await c.call('totp-start')
  const secret = keep(start.data.secret as string)
  const done = await c.call('totp-confirm', { code: await totp(secret, email) })
  return { secret, done }
}

async function onboard(inviter: Client, role: string, email: string): Promise<Staff> {
  const inv = await inviter.call('invite-create', { email, role })
  if (inv.status !== 200) throw new Error(`invite ${role} failed: ${JSON.stringify(inv.data)}`)
  const token = keep((await nextMail(email)).text.match(/#t=([A-Za-z0-9_-]+)/)![1])
  const c = new Client(role)
  const password = pw()
  const reg = await c.call('register-invite', { token, fullName: `Test ${role}`, countryCode: '+91', mobile: '98765 43210', password })
  if (reg.status !== 200) throw new Error(`register ${role}: ${JSON.stringify(reg.data)}`)
  const ver = await c.call('registration-verify', { code: await nextCode(email) })
  if (ver.status !== 200) throw new Error(`verify ${role}: ${JSON.stringify(ver.data)}`)
  const { secret, done } = await enrolTotp(c, email)
  if (done.status !== 200) throw new Error(`totp ${role}: ${JSON.stringify(done.data)}`)
  const me = await c.meUser()
  return { client: c, email, password, secret, id: me!.id, role }
}

async function reauth(s: Staff) {
  const a = await s.client.call('reauth-password', { password: s.password })
  const b = await s.client.call('mfa-totp', { code: await totp(s.secret, s.email) })
  return a.status === 200 && b.status === 200
}

async function loginFull(s: Staff) {
  const c = new Client(`${s.role}-login`)
  await c.call('login', { email: s.email, password: s.password })
  await c.call('mfa-totp', { code: await totp(s.secret, s.email) })
  s.client = c
  return c
}

/* ------------------------------------------------------------------ cleanup */

const createdPosts: number[] = []

async function resetAuthState() {
  await q(`TRUNCATE ich_auth_setup_tokens, ich_auth_invitations, ich_auth_registrations, ich_auth_challenges, ich_auth_rate_events,
                    ich_auth_sessions, ich_auth_credentials, ich_auth_totp, ich_auth_passkeys, ich_auth_webauthn_challenges,
                    ich_auth_recovery_codes CASCADE`)
  await q(`UPDATE ich_auth_setup SET owner_user_id = NULL, claimed_at = NULL, activated_at = NULL WHERE id = 1`)
  await q(`DELETE FROM seo_suggestions`)
  for (const id of createdPosts) await payload.delete({ collection: 'posts', id, overrideAccess: true }).catch(() => undefined)
  await payload.delete({ collection: 'users', where: { email: { like: '@example.test' } }, overrideAccess: true })
  for (const id of createdMedia) await payload.delete({ collection: 'media', id, overrideAccess: true }).catch(() => undefined)
}
const createdMedia: Array<number | string> = []

/** Multipart upload to Payload's REST API, as the given (signed-in) client. */
async function upload(client: Client, buf: Buffer, filename: string, type: string) {
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(buf)], { type }), filename)
  form.append('_payload', JSON.stringify({ alt: `Test ${filename}` }))
  const res = await client.raw('/api/media', { method: 'POST', body: form })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: any = await res.json().catch(() => ({}))
  if (data?.doc?.id) createdMedia.push(data.doc.id)
  return { status: res.status, doc: data?.doc }
}

/* ================================================================== RUN */

const { rows: realUsers } = await q<{ n: string }>(`SELECT count(*)::text AS n FROM users WHERE email NOT LIKE '%@example.test'`)
if (Number(realUsers[0].n) > 0) {
  console.error('Refusing to run: this database has real (non-test) users. Run the tests on a fresh install only.')
  process.exit(1)
}
try {
  await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' })
} catch {
  console.error(`Mailpit is not reachable at ${MAILPIT}. Start it with: pnpm mailpit`)
  process.exit(1)
}
// The tests register a business; put the real brand settings back afterwards.
const { rows: brandBefore } = await q<Record<string, unknown>>(`SELECT site_name, tagline, default_meta_description, logo_id, color_mode FROM site_settings LIMIT 1`)
await resetAuthState()

try {
  /* ---------------------------------------------------------------- 1 */
  phase('1. Fresh install is locked down')
  const anon = new Client('anon')
  {
    const r = await anon.rest('POST', '/api/users/first-register', { email: 'evil@example.test', password: 'x'.repeat(20), role: 'owner' })
    check("Payload's first-register endpoint is gone (404)", r.status === 404, r.status)
    const r2 = await anon.rest('GET', '/admin/create-first-user')
    check('Admin create-first-user screen redirects to /auth', r2.status === 307 && (r2.location ?? '').endsWith('/auth'), r2)
    const r3 = await anon.rest('POST', '/api/users', { name: 'Evil', email: 'evil@example.test', role: 'owner', status: 'active' })
    check('REST POST /api/users is refused', r3.status === 403 || r3.status === 401, r3.status)
    const r4 = await anon.rest('POST', '/api/graphql', {
      query: 'mutation { createUser(data: { name: "Evil", email: "evil@example.test" }) { id } }',
    })
    check('GraphQL createUser is refused', Array.isArray(r4.data?.errors) && r4.data.errors.length > 0, r4.data)
    const { rows } = await q<{ n: string }>(`SELECT count(*)::text AS n FROM users`)
    check('No user was created by any of those', rows[0].n === '0', rows[0].n)
    const r5 = await anon.rest('POST', '/api/users/login', { email: 'a@example.test', password: 'x' })
    check("Payload's password login endpoint is gone (404)", r5.status === 404, r5.status)
    const r6 = await new Client('nokey').call('register-owner', { businessName: 'First Visitor Co', fullName: 'First Visitor', email: 'first-visitor@example.test', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Fresh install: Register works without any setup key', r6.status === 200 && r6.data.next === '/auth/verify-email', r6)
    const settingsNow = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
    check('Business name is not applied before the email is verified', settingsNow.siteName !== 'First Visitor Co', settingsNow.siteName)
    await q(`DELETE FROM ich_auth_registrations WHERE email = 'first-visitor@example.test'`)
    await resetIpLimits()
    const r7 = await anon.call('register-owner', { token: randomToken(), businessName: 'Evil Corp', fullName: 'Evil', email: 'evil@example.test', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Owner registration with a made-up link is refused', r7.status === 403, r7)
    const r8 = await anon.rest('GET', '/admin')
    check('Anonymous /admin redirects to sign-in', r8.status >= 300 && r8.status < 400 && (r8.location ?? '').endsWith('/auth'), [r8.status, r8.location])
    const r9 = await anon.rest('GET', '/api/users')
    check('Anonymous cannot list users', r9.status === 403 || r9.status === 401, r9.status)
    for (const path of ['/auth', '/auth/login']) {
      const e = await anon.rest('GET', path)
      check(`Fresh install: ${path} opens the Register screen`, e.status === 307 && (e.location ?? '').endsWith('/auth/register'), [e.status, e.location])
    }
    const reg = await anon.rest('GET', '/auth/register')
    check('Fresh install: /auth/register renders', reg.status === 200, reg.status)
    check('Fresh install: no business name is shown before registration', !String(reg.data).includes('Indian Craft Hub'))
    const old = await anon.rest('GET', '/setup')
    check('Old /setup links forward to /auth/register', old.status === 307 && (old.location ?? '').endsWith('/auth/register'), [old.status, old.location])
  }

  /* ---------------------------------------------------------------- 2 */
  phase('2. Setup CLI, abandoned sign-up before email verification')
  const cli1 = runCli('auth:owner-setup')
  check('CLI prints a setup link (token in URL fragment)', cli1.code === 0 && Boolean(cli1.link), cli1.out.slice(-300))
  const link1 = keep(cli1.link!)
  const abandon = new Client('abandoner')
  {
    const r = await abandon.call('register-owner', { token: link1, businessName: 'Abandoned Studio', fullName: 'Abandoned Person', email: 'abandoned@example.test', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Registration with link 1 starts (pending email)', r.status === 200 && r.data.delivered === true, r)
    await nextCode('abandoned@example.test')
    const cli2 = runCli('auth:owner-setup')
    check('A new link can be issued while a sign-up is only pending email', cli2.code === 0 && Boolean(cli2.link), cli2.out.slice(-300))
    keep(cli2.link!)
    const { rows } = await q<{ status: string; ph: string }>(`SELECT status, password_hash AS ph FROM ich_auth_registrations WHERE email = 'abandoned@example.test'`)
    check('The abandoned registration is marked abandoned and its password hash wiped', rows[0]?.status === 'abandoned' && rows[0].ph === '', rows[0])
    const s = await abandon.call('registration-status')
    check('The abandoned sign-up can no longer continue', s.status === 401, s)
    const c1 = await anon.call('setup-check', { token: link1 })
    check('Link 1 is no longer valid', c1.data.ok === false, c1.data)
  }

  /* ---------------------------------------------------------------- 3 */
  phase('3. Two simultaneous owner sign-ups: only one can claim ownership')
  await resetIpLimits()
  const tX = keep(randomToken())
  const tY = keep(randomToken())
  await q(`INSERT INTO ich_auth_setup_tokens (token_hash, expires_at) VALUES ($1, now() + interval '30 minutes'), ($2, now() + interval '30 minutes')`, [sha256(tX), sha256(tY)])
  const X = new Client('X')
  const Y = new Client('Y')
  const pX = pw()
  await X.call('register-owner', { token: tX, businessName: 'Racer X Studio', fullName: 'Racer X', email: 'racer-x@example.test', countryCode: '+91', mobile: '9876543210', password: pX })
  await Y.call('register-owner', { token: tY, businessName: 'Racer Y Studio', fullName: 'Racer Y', email: 'racer-y@example.test', countryCode: '+91', mobile: '9876543211', password: pw() })
  const [cX, cY] = [await nextCode('racer-x@example.test'), await nextCode('racer-y@example.test')]
  const [vX, vY] = await Promise.all([X.call('registration-verify', { code: cX }), Y.call('registration-verify', { code: cY })])
  const winners = [vX, vY].filter((v) => v.status === 200).length
  const loser = [vX, vY].find((v) => v.status !== 200)
  check('Exactly one concurrent verification wins', winners === 1, [vX, vY])
  check('The other gets 409 owner_claimed', loser?.status === 409 && loser.data.code === 'owner_claimed', loser)
  const { rows: ownerCount } = await q<{ n: string }>(`SELECT count(*)::text AS n FROM users WHERE role = 'owner'`)
  check('Exactly one owner row exists', ownerCount[0].n === '1', ownerCount[0].n)
  const ghost = vX.status === 200 ? X : Y
  const ghostEmail = vX.status === 200 ? 'racer-x@example.test' : 'racer-y@example.test'

  phase('4. A pending account (email verified, no MFA) cannot reach the CMS')
  {
    const { rows } = await q<{ status: string; mobile: string; mobile_verified: boolean; email_verified_at: Date | null }>(
      `SELECT status::text AS status, mobile, mobile_verified, email_verified_at FROM users WHERE email = $1`,
      [ghostEmail],
    )
    check('User is pending_mfa, mobile normalised to E.164 and unverified', rows[0]?.status === 'pending_mfa' && /^\+91\d{10}$/.test(rows[0].mobile) && rows[0].mobile_verified === false, rows[0])
    check('/api/users/me returns no user for the enrolment session', (await ghost.meUser()) === null)
    const adm = await ghost.rest('GET', '/admin')
    check('/admin sends a pending account to MFA setup (no dashboard)', adm.status >= 300 && adm.status < 400 && (adm.location ?? '').includes('/auth/mfa/setup'), [adm.status, adm.location])
    const u = await ghost.rest('GET', '/api/users')
    check('Pending account cannot list users over REST', u.status === 403 || u.status === 401, u.status)
    const drafts = await ghost.rest('GET', '/api/posts?draft=true&where[_status][equals]=draft&limit=1')
    check('Pending account sees no draft posts', (drafts.data?.docs ?? []).length === 0, drafts.data?.totalDocs)
    const st = await ghost.call('staff-list')
    check('Pending account cannot open staff management', st.status === 401 || st.status === 403, st)
    const gq = await ghost.rest('POST', '/api/graphql', { query: '{ Users { docs { email } } }' })
    check('Pending account cannot query users over GraphQL', !gq.data?.data?.Users?.docs?.length, gq.data)
    const cli = runCli('auth:owner-setup')
    check('CLI refuses a new link while an owner sign-up is in progress', cli.code !== 0 && /in progress/i.test(cli.out), cli.out.slice(-300))
    // Abandon it: simulate 25 hours passing and run the cleanup.
    await q(`UPDATE users SET created_at = now() - interval '25 hours' WHERE email = $1`, [ghostEmail])
    const cleaned = await cleanupAbandoned({ force: true })
    check('Cleanup removes the abandoned pending owner', cleaned.removedPendingAccounts === 1, cleaned)
    const { rows: setup } = await q<{ owner_user_id: number | null }>(`SELECT owner_user_id FROM ich_auth_setup WHERE id = 1`)
    check('Setup claim is released', setup[0].owner_user_id === null, setup[0])
    const me = await ghost.call('me')
    check("The abandoned account's session is gone", me.data.signedIn === false, me.data)
  }

  phase('4b. Restarting an unfinished owner sign-up from the CLI')
  {
    await resetIpLimits()
    const t = keep(randomToken())
    await q(`INSERT INTO ich_auth_setup_tokens (token_hash, expires_at) VALUES ($1, now() + interval '30 minutes')`, [sha256(t)])
    const P = new Client('pending-owner')
    await P.call('register-owner', { token: t, businessName: 'Pending Studio', fullName: 'Pending Owner', email: 'pending-owner@example.test', countryCode: '+91', mobile: '9876543210', password: pw() })
    const v = await P.call('registration-verify', { code: await nextCode('pending-owner@example.test') })
    check('A second unfinished owner sign-up (email verified, no MFA)', v.status === 200, v)
    const r = runCli('auth:owner-setup', '--restart')
    check('`auth:owner-setup --restart` discards it and prints a new link', r.code === 0 && /Discarded/.test(r.out) && Boolean(r.link), r.out.slice(-300))
    if (r.link) keep(r.link)
    const { rows } = await q<{ n: string }>(`SELECT count(*)::text AS n FROM users WHERE email = 'pending-owner@example.test'`)
    check('The unfinished account is removed', rows[0].n === '0', rows[0].n)
    check("Its enrolment session no longer works", (await P.call('me')).data.signedIn === false)
  }

  /* ---------------------------------------------------------------- 5 */
  phase('5. Owner registration: validation, single-use link, email code rules')
  await resetIpLimits()
  const cli3 = runCli('auth:owner-setup')
  check('After cleanup a new setup link can be issued', cli3.code === 0 && Boolean(cli3.link), cli3.out.slice(-300))
  const link3 = keep(cli3.link!)
  const ownerEmail = 'owner@example.test'
  const typoEmail = 'owner-typo@example.test'
  const ownerPassword = pw()
  const O = new Client('owner')
  const base = { token: link3, businessName: 'Test Craft Studio', fullName: 'Site Owner', email: typoEmail, countryCode: '+91', mobile: '98765 43210' }
  {
    for (const extra of [{ role: 'admin' }, { status: 'active' }, { emailVerified: true }, { mobileVerified: true }]) {
      const r = await O.call('register-owner', { ...base, password: ownerPassword, ...extra })
      check(`Client-supplied ${Object.keys(extra)[0]} is rejected`, r.status === 400 && r.data.code === 'forbidden_fields', r)
    }
    const weak = [
      ['5 characters', 'Ab1!x'],
      ['no capital letter', 'lower-case-only-7!x'],
      ['no small letter', 'UPPER-CASE-ONLY-7!X'],
      ['no number', 'NoNumbersHere-at-all!'],
      ['no special character', 'NoSpecialChars12345x'],
      ['common password', 'Password1!'],
      ['repeated characters', 'Aa1!Aa1!Aa1!Aa1!Aa1!'],
      ['contains the business name', 'TestCraftStudio2024!'],
      ['longer than 128 characters', 'x7Q!'.repeat(33)],
    ]
    for (const [what, p] of weak) {
      const r = await O.call('register-owner', { ...base, password: p })
      check(`Password rejected: ${what}`, r.status === 400, r)
    }
    const miss = await O.call('register-owner', { ...base, password: 'only lowercase letters here' })
    check('Missing rules are named in the error', miss.status === 400 && miss.data.code === 'password_rules' && /capital letter/.test(miss.data.error) && /number/.test(miss.data.error) && /special character/.test(miss.data.error), miss.data)
    await resetIpLimits()
    const long = await O.clone('long').call('setup-check', { token: link3 })
    check('Weak-password attempts did not use up the link', long.data.ok === true, long.data)
    const badMobile = await O.call('register-owner', { ...base, mobile: '12', password: ownerPassword })
    check('Invalid mobile number rejected', badMobile.status === 400, badMobile)
    const badEmail = await O.call('register-owner', { ...base, email: 'not-an-email', password: ownerPassword })
    check('Invalid email rejected', badEmail.status === 400, badEmail)

    // The same link used twice at the same moment: only one registration may start.
    const O2 = new Client('owner-race')
    const [ra, rb] = await Promise.all([
      O.call('register-owner', { ...base, password: ownerPassword }),
      O2.call('register-owner', { ...base, email: 'intruder@example.test', password: pw() }),
    ])
    check('Same setup link used concurrently: exactly one succeeds', [ra, rb].filter((r) => r.status === 200).length === 1, [ra.status, rb.status])
    if (ra.status !== 200) throw new Error('Owner registration lost the race; rerun the tests.')
    const reuse = await new Client('reuse').call('register-owner', { ...base, email: 'later@example.test', password: pw() })
    check('Setup link cannot be reused', reuse.status === 403, reuse)
    const { rows: regs } = await q<{ password_hash: string }>(`SELECT password_hash FROM ich_auth_registrations WHERE email = $1`, [typoEmail])
    check('Pending password is stored as an Argon2id hash', regs[0]?.password_hash.startsWith('$argon2id$'), regs[0]?.password_hash.slice(0, 12))
  }

  const code1 = await nextCode(typoEmail)
  {
    const st = await O.call('registration-status')
    check('Verify screen shows the email and allows correcting it', st.data.email === typoEmail && st.data.canChangeEmail === true, st.data)
    const wrong = await O.call('registration-verify', { code: code1 === '000000' ? '111111' : '000000' })
    check('Incorrect code rejected with attempts remaining', wrong.status === 400 && wrong.data.remaining === 4, wrong)
    const early = await O.call('registration-change-email', { email: ownerEmail })
    check('Changing the email respects the 60 s resend cooldown', early.status === 429, early)
    const earlyResend = await O.call('registration-resend')
    check('Resend inside the cooldown is refused', earlyResend.status === 429, earlyResend)
    await skipCooldown(typoEmail)
    const ch = await O.call('registration-change-email', { email: ownerEmail })
    check('Email corrected; new code sent to the new address', ch.status === 200 && ch.data.delivered === true, ch)
    const old = await O.call('registration-verify', { code: code1 })
    check('Code sent to the old address no longer works (superseded)', old.status === 400, old)
  }
  const code2 = await nextCode(ownerEmail)
  await skipCooldown(ownerEmail)
  {
    const rs = await O.call('registration-resend')
    check('Resend works after the cooldown', rs.status === 200 && rs.data.delivered === true, rs)
    const sup = await O.call('registration-verify', { code: code2 })
    check('Previous code is invalid after a resend (superseded)', sup.status === 400 && code2 !== '', sup)
  }
  const code3 = await nextCode(ownerEmail)
  {
    await q(`UPDATE ich_auth_challenges SET expires_at = now() - interval '1 second' WHERE email = $1 AND consumed_at IS NULL AND superseded_at IS NULL`, [ownerEmail])
    const exp = await O.call('registration-verify', { code: code3 })
    check('Expired code rejected (410)', exp.status === 410 && exp.data.code === 'code_expired', exp)
    const { rows: agg } = await q<{ n: string }>(`SELECT count(*)::text AS n FROM ich_auth_rate_events WHERE bucket = 'otp_fail_subject'`)
    check('Failed guesses are kept in the persistent aggregate counter across resends', Number(agg[0].n) >= 3, agg[0].n)
  }
  await skipCooldown(ownerEmail)
  await O.call('registration-resend')
  const code4 = await nextCode(ownerEmail)
  {
    const { rows } = await q<{ code_hmac: string }>(`SELECT code_hmac FROM ich_auth_challenges WHERE email = $1`, [ownerEmail])
    check('Codes are stored only as HMACs', rows.every((r) => /^[0-9a-f]{64}$/.test(r.code_hmac) && r.code_hmac !== code4), rows.length)
    const before = O.clone('owner-before-verify')
    const clones = [1, 2, 3, 4].map((i) => O.clone(`par${i}`))
    const attempts = await Promise.all(clones.map((c) => c.call('registration-verify', { code: code4 })))
    const ok = attempts.filter((a) => a.status === 200)
    check('Concurrent verification of the same code: exactly one succeeds', ok.length === 1, attempts.map((a) => `${a.status}:${a.data.code ?? ''}`))
    // Continue with the winning browser's cookies (its enrolment session).
    const win = clones[attempts.findIndex((a) => a.status === 200)]
    if (win) {
      O.cookies = win.cookies
      O.setCookies.push(...win.setCookies)
    }
    const replay = await before.call('registration-verify', { code: code4 })
    check('Reusing a consumed code fails', replay.status === 401 || replay.status === 409 || replay.status === 400, replay)
    const { rows: u } = await q<{ n: string }>(`SELECT count(*)::text AS n FROM users WHERE email = $1`, [ownerEmail])
    check('Only one owner account was created', u[0].n === '1', u[0].n)
  }

  phase('6. Owner MFA enrolment, recovery codes, first dashboard login')
  let owner: Staff
  {
    const me = await O.call('me')
    check('After email verification the session is enrolment-only', me.data.stage === 'enrol' && me.data.user.status === 'pending_mfa', me.data)
    check('Enrolment session has no CMS access', (await O.meUser()) === null)
    const enrolCookie = O.cookies.get('ich_session')
    const start = await O.call('totp-start')
    const secret = keep(start.data.secret as string)
    check('TOTP setup returns a QR code and secret', start.status === 200 && start.data.qrSvg?.startsWith('<svg') && secret.length >= 32, start.status)
    const bad = await O.call('totp-confirm', { code: '000000' })
    check('Wrong authenticator code rejected', bad.status === 400, bad)
    const done = await O.call('totp-confirm', { code: await totp(secret, ownerEmail) })
    check('Correct code finishes enrolment and returns 10 recovery codes', done.status === 200 && done.data.recoveryCodes?.length === 10 && done.data.next === '/admin', done.data.next)
    done.data.recoveryCodes?.forEach((c: string) => keep(c))
    check('Session token rotated after MFA', O.cookies.get('ich_session') !== enrolCookie)
    const old = new Client('old-enrol')
    old.cookies.set('ich_session', enrolCookie!)
    check('Old enrolment token no longer works', (await old.call('me')).data.signedIn === false)
    const meUser = await O.meUser()
    check('Owner now has CMS access', meUser?.role === 'owner', meUser)
    const adm = await O.rest('GET', '/admin')
    check('Dashboard (/admin) loads for the owner', adm.status === 200, adm.status)
    const { rows } = await q<{ activated_at: Date | null }>(`SELECT activated_at FROM ich_auth_setup WHERE id = 1`)
    check('First-owner setup is marked complete', Boolean(rows[0].activated_at))
    const { rows: rc } = await q<{ code_hmac: string }>(`SELECT code_hmac FROM ich_auth_recovery_codes WHERE user_id = $1`, [meUser!.id])
    check('Recovery codes stored only as HMACs', rc.length === 10 && rc.every((r) => !done.data.recoveryCodes.includes(r.code_hmac)), rc.length)
    const { rows: ts } = await q<{ secret_enc: string }>(`SELECT secret_enc FROM ich_auth_totp WHERE user_id = $1`, [meUser!.id])
    check('TOTP secret stored encrypted', ts.length === 1 && !ts[0].secret_enc.includes(secret), ts.length)
    const cli = runCli('auth:owner-setup')
    check('Duplicate owner setup: CLI refuses once an owner exists', cli.code !== 0 && /already exists/i.test(cli.out), cli.out.slice(-200))
    for (const path of ['/auth', '/auth/register']) {
      const e = await anon.rest('GET', path)
      check(`After setup: ${path} goes to Login (registration closed)`, e.status === 307 && (e.location ?? '').endsWith('/auth/login'), [e.status, e.location])
    }
    const closed = await new Client('late').call('register-owner', { businessName: 'Late Co', fullName: 'Late Person', email: 'late@example.test', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('After setup: registering without an invitation is refused (registration closed)', closed.status === 403 && closed.data.code === 'registration_closed', closed.data)
    const lp = await anon.rest('GET', '/auth/login')
    check('After setup: /auth/login renders with a Forgot password link', lp.status === 200 && String(lp.data).includes('/auth/forgot'), lp.status)
    const chk = await anon.call('setup-check', { token: link3 })
    check('Old setup link reports owner_exists', chk.data.ok === false, chk.data)
    const sc = O.setCookies.find((c) => c.startsWith('ich_session='))!
    check('Session cookie is HttpOnly + SameSite=Lax (Secure is added automatically on https)', /httponly/i.test(sc) && /samesite=lax/i.test(sc), sc.replace(/=[^;]+/, '=…'))
    owner = { client: O, email: ownerEmail, password: ownerPassword, secret, id: meUser!.id, role: 'owner' }
    ;(owner as Staff & { recovery: string[] }).recovery = done.data.recoveryCodes
  }

  /* ---------------------------------------------------------------- 7 */
  phase('7. Sign-in, MFA, recovery codes, sessions')
  await resetIpLimits()
  {
    const L = new Client('login')
    const bad = await L.call('login', { email: ownerEmail, password: 'wrong-password-123456' })
    const unknown = await L.call('login', { email: 'nobody@example.test', password: 'wrong-password-123456' })
    check('Wrong password: "Incorrect password" (401 wrong_password)', bad.status === 401 && bad.data.code === 'wrong_password', bad.data)
    check('Unknown email: "You are not registered" (404 not_registered)', unknown.status === 404 && unknown.data.code === 'not_registered' && /not registered/i.test(unknown.data.error), unknown.data)
    const ok = await L.call('login', { email: ownerEmail, password: ownerPassword })
    check('Correct password leads to the MFA step, not the dashboard', ok.status === 200 && ok.data.next === '/auth/mfa', ok.data)
    check('MFA-stage session has no CMS access', (await L.meUser()) === null)
    const adm = await L.rest('GET', '/admin')
    check('MFA-stage session cannot open /admin (sent to /auth/mfa)', adm.status >= 300 && adm.status < 400 && (adm.location ?? '').includes('/auth/mfa'), [adm.status, adm.location])
    const mfaCookie = L.cookies.get('ich_session')
    const code = await totp(owner.secret, ownerEmail)
    const m = await L.call('mfa-totp', { code })
    check('Authenticator code completes sign-in', m.status === 200 && m.data.next === '/admin', m)
    check('Session rotated after MFA', L.cookies.get('ich_session') !== mfaCookie)
    check('Signed-in session has CMS access', (await L.meUser())?.role === 'owner')

    const L2 = new Client('replay')
    await L2.call('login', { email: ownerEmail, password: ownerPassword })
    const rep = await L2.call('mfa-totp', { code })
    check('Replaying the same authenticator code is rejected', rep.status === 400, rep)
    const rec = (owner as Staff & { recovery: string[] }).recovery
    const r1 = await L2.call('mfa-recovery', { code: rec[0] })
    check('Recovery code signs in', r1.status === 200, r1)
    const L3 = new Client('recovery-reuse')
    await L3.call('login', { email: ownerEmail, password: ownerPassword })
    const r2 = await L3.call('mfa-recovery', { code: rec[0] })
    check('Recovery code works only once', r2.status === 400, r2)
    for (let i = 0; i < 4; i++) await L3.call('mfa-totp', { code: '000000' })
    const kicked = await L3.call('mfa-totp', { code: '000000' })
    check('5 wrong second-factor attempts end the sign-in session', kicked.status === 401 && kicked.data.code === 'not_signed_in', kicked)

    const out = L.clone('logout')
    const lo = await out.call('logout')
    check('Logout succeeds', lo.status === 200, lo)
    check('Logged-out session token is revoked server-side', (await L.meUser()) === null && (await L.call('me')).data.signedIn === false)

    await q(`UPDATE ich_auth_sessions SET idle_expires_at = now() - interval '1 second' WHERE user_id = $1 AND revoked_at IS NULL`, [owner.id])
    check('Idle-expired session is rejected', (await L2.call('me')).data.signedIn === false)
    await q(`DELETE FROM ich_auth_rate_events WHERE bucket = 'mfa_fail_user'`)
    await loginFull(owner)
    check('Owner can sign in again', (await owner.client.meUser())?.role === 'owner')
  }

  /* ---------------------------------------------------------------- 8 */
  phase('8. Invitations and roles')
  await resetIpLimits()
  const admin = await onboard(owner.client, 'admin', 'admin@example.test')
  check('Super Admin invites an Admin; Admin finishes email + MFA', (await admin.client.meUser())?.role === 'admin')
  const editor = await onboard(owner.client, 'editor', 'editor@example.test')
  check('Super Admin invites an Editor', (await editor.client.meUser())?.role === 'editor')
  const author = await onboard(owner.client, 'author', 'author@example.test')
  check('Super Admin invites an Author', (await author.client.meUser())?.role === 'author')
  await resetIpLimits()
  const helper = await onboard(owner.client, 'seo_helper', 'seo@example.test')
  check('Super Admin invites an SEO Helper', (await helper.client.meUser())?.role === 'seo_helper')
  {
    for (const role of ['owner', 'admin', 'editor', 'author', 'seo_helper']) {
      const r = await admin.client.call('invite-create', { email: `x-${role}@example.test`, role })
      check(`Only the Super Admin gives access: Admin cannot invite ${role}`, r.status === 403, r)
    }
    const al = await admin.client.call('staff-list')
    check('Admin cannot open team management', al.status === 403, al)
    const ed = await editor.client.call('invite-create', { email: 'x@example.test', role: 'author' })
    check('Editor cannot invite anyone', ed.status === 403, ed)
    const bogus = await owner.client.call('invite-create', { email: 'y@example.test', role: 'superuser' })
    check('Unknown role rejected', bogus.status === 403, bogus)

    // Invitation-bound email and role, single use, expiry
    const inv = await owner.client.call('invite-create', { email: 'bound@example.test', role: 'author' })
    const token = keep((await nextMail('bound@example.test')).text.match(/#t=([A-Za-z0-9_-]+)/)![1])
    check('Invitation link returned to inviter too (for mail outages)', inv.data.link?.includes('/auth/invite#t='))
    const B = new Client('bound')
    const roleEsc = await B.call('register-invite', { token, fullName: 'Bound', countryCode: '+91', mobile: '9876543210', password: pw(), role: 'owner' })
    check('Invite sign-up cannot request a different role', roleEsc.status === 400 && roleEsc.data.code === 'forbidden_fields', roleEsc)
    const other = await B.call('register-invite', { token, fullName: 'Bound', email: 'other@example.test', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Invite sign-up cannot use a different email', other.status === 400, other)
    const ok = await B.call('register-invite', { token, fullName: 'Bound Person', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Invite sign-up starts for the invited email', ok.status === 200 && ok.data.email === 'bound@example.test', ok)
    const chg = await B.call('registration-change-email', { email: 'other@example.test' })
    check('Invited email cannot be changed on the verify screen', chg.status === 400, chg)
    // Abandoned invite sign-up: start again later with the same link.
    const B2 = new Client('bound-again')
    await skipCooldown('bound@example.test')
    const again = await B2.call('register-invite', { token, fullName: 'Bound Person', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Abandoned invite sign-up can be restarted from the same link', again.status === 200, again)
    check('…and the earlier attempt is invalidated', (await B.call('registration-status')).status === 401)
    const v = await B2.call('registration-verify', { code: await nextCode('bound@example.test') })
    check('Restarted invite sign-up verifies its email', v.status === 200, v)
    check('Invited user verified and placed in MFA enrolment with the invited role', (await B2.call('me')).data.user?.role === 'author')
    const used = await new Client('used').call('invite-check', { token })
    check('Accepted invitation cannot be reused', used.data.ok === false, used.data)

    await owner.client.call('invite-create', { email: 'late@example.test', role: 'editor' })
    const lateToken = (await nextMail('late@example.test')).text.match(/#t=([A-Za-z0-9_-]+)/)![1]
    await q(`UPDATE ich_auth_invitations SET expires_at = now() - interval '1 second' WHERE email = 'late@example.test'`)
    const late = await new Client('late').call('register-invite', { token: lateToken, fullName: 'Late', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Expired invitation refused', late.status === 403, late)

    await owner.client.call('invite-create', { email: 'revoked@example.test', role: 'editor' })
    const revToken = (await nextMail('revoked@example.test')).text.match(/#t=([A-Za-z0-9_-]+)/)![1]
    const list = await owner.client.call('staff-list')
    const invId = list.data.invites.find((i: { email: string }) => i.email === 'revoked@example.test').id
    await owner.client.call('invite-revoke', { id: invId })
    const rv = await new Client('rev').call('invite-check', { token: revToken })
    check('Revoked invitation refused', rv.data.ok === false, rv.data)
  }

  /* ---------------------------------------------------------------- 8b */
  phase('8b. Business name, logo colours and WebP uploads')
  {
    const login = await new Client('brand-anon').rest('GET', '/auth/login')
    check('Business name from registration is shown on the sign-in screen', String(login.data).includes('Test Craft Studio'))
    const home = await new Client('brand-home').rest('GET', '/')
    check('Business name is shown on the website', String(home.data).includes('Test Craft Studio'))
    const inv = await new Client('inv-bn').call('register-invite', { token: randomToken(), businessName: 'Hijack', fullName: 'X Y', countryCode: '+91', mobile: '9876543210', password: pw() })
    check('Invited people cannot set the business name', inv.status === 400 && inv.data.code === 'forbidden_fields', inv.data)

    // A logo in strong red (left) and blue (right).
    const png = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#d61f1f' } })
      .composite([{ input: await sharp({ create: { width: 100, height: 100, channels: 3, background: '#1f3fd6' } }).png().toBuffer(), left: 100, top: 0 }])
      .png()
      .toBuffer()
    const up = await upload(owner.client, png, 'logo.png', 'image/png')
    check('PNG upload is stored as WebP', up.status === 201 && up.doc?.mimeType === 'image/webp' && /\.webp$/.test(up.doc?.filename ?? ''), [up.status, up.doc?.mimeType, up.doc?.filename])
    const sizes = Object.values(up.doc?.sizes ?? {}) as Array<{ mimeType?: string; filename?: string }>
    check('Every generated image size is WebP', sizes.length >= 3 && sizes.every((z) => !z.filename || z.mimeType === 'image/webp'), sizes.map((z) => z.mimeType))
    const file = await owner.client.raw(new URL(up.doc?.url ?? '/missing', BASE).pathname)
    check('Uploaded file is served as image/webp', file.status === 200 && (file.headers.get('content-type') ?? '').includes('image/webp'), [file.status, file.headers.get('content-type')])
    const pal = up.doc?.palette
    check('Logo colours are read from the image', Boolean(pal?.primary && pal?.secondary && pal?.accent), pal)
    const forged = await owner.client.rest('PATCH', `/api/media/${up.doc?.id}`, { palette: { primary: '#000000', secondary: '#000000', accent: '#000000' } })
    check('The colour palette cannot be forged through the API', forged.status === 200 && forged.data.doc?.palette?.primary === pal?.primary, forged.data.doc?.palette)

    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#22aa55' } }).jpeg().toBuffer()
    const upJ = await upload(owner.client, jpg, 'photo.jpg', 'image/jpeg')
    check('JPEG upload is stored as WebP', upJ.status === 201 && upJ.doc?.mimeType === 'image/webp' && /\.webp$/.test(upJ.doc?.filename ?? ''), [upJ.status, upJ.doc?.mimeType])

    const set = await owner.client.rest('POST', '/api/globals/site-settings', { logo: up.doc?.id, colorMode: 'logo' })
    check('Super Admin sets the logo in Site Settings', set.status === 200, set.status)
    const themed = String((await new Client('brand-t').rest('GET', '/auth/login')).data)
    check('Logo colours are applied to the sign-in screen', themed.includes('id="brand-theme"') && themed.includes('--color-orange-500'))
    check('Logo is shown on the sign-in screen', themed.includes(String(up.doc?.sizes?.logo?.filename ?? up.doc?.filename)))
    const site = String((await new Client('brand-s').rest('GET', '/')).data)
    check('Logo colours are applied to the website', site.includes('id="brand-theme"'))
    await owner.client.rest('POST', '/api/globals/site-settings', { colorMode: 'default' })
    const plain = String((await new Client('brand-d').rest('GET', '/auth/login')).data)
    check('Choosing "Default colours" switches the logo colours off', !plain.includes('id="brand-theme"'))
    await owner.client.rest('POST', '/api/globals/site-settings', { logo: null, colorMode: 'logo' })
  }

  phase('9. Role changes, re-authentication, last-owner protection, escalation attempts')
  {
    const noReauth = await new Client('x').call('role-change', { userId: author.id, role: 'editor' })
    check('Role change without a session is refused', noReauth.status === 401, noReauth)
    // A fresh sign-in counts as recent re-auth; age it so we can test the re-auth requirement.
    await q(`UPDATE ich_auth_sessions SET reauth_at = now() - interval '11 minutes' WHERE user_id IN ($1, $2)`, [owner.id, admin.id])
    const r1 = await owner.client.call('role-change', { userId: author.id, role: 'editor' })
    check('Role change needs recent re-authentication', r1.status === 403 && r1.data.code === 'reauth_required', r1)
    const e1 = await owner.client.call('email-change-start', { email: 'new-owner@example.test' })
    check('Email change needs recent re-authentication', e1.status === 403 && e1.data.code === 'reauth_required', e1)
    const g1 = await owner.client.call('recovery-regenerate')
    check('Recovery-code regeneration needs recent re-authentication', g1.status === 403 && g1.data.code === 'reauth_required', g1)
    const t1 = await owner.client.call('totp-start')
    check('Replacing the authenticator needs recent re-authentication', t1.status === 403 && t1.data.code === 'reauth_required', t1)
    const badPw = await owner.client.call('reauth-password', { password: 'not-the-password-123' })
    check('Re-auth with a wrong password fails', badPw.status === 401 || badPw.status === 400, badPw)
    const skip = await owner.client.call('mfa-totp', { code: await totp(owner.secret, ownerEmail) })
    check('Re-auth second factor without the password step is refused', skip.status === 403, skip)
    check('Owner re-authenticates (password + TOTP)', await reauth(owner))

    const self = await owner.client.call('role-change', { userId: owner.id, role: 'admin' })
    check('The last active owner cannot be demoted', self.status === 409 && self.data.code === 'last_owner', self)
    const dis = await owner.client.call('user-disable', { userId: owner.id, disabled: true })
    check('The owner cannot disable themselves', dis.status === 400, dis)

    check('Admin re-authenticates', await reauth(admin))
    const a1 = await admin.client.call('role-change', { userId: owner.id, role: 'editor' })
    check('Admin cannot change the owner', a1.status === 403, a1)
    const a2 = await admin.client.call('role-change', { userId: editor.id, role: 'admin' })
    check('Admin cannot promote anyone to Admin', a2.status === 403, a2)
    const a3 = await admin.client.call('user-disable', { userId: owner.id, disabled: true })
    check('Admin cannot disable the owner', a3.status === 403, a3)

    const authorSession = author.client.clone('author-old')
    const a5 = await admin.client.call('role-change', { userId: author.id, role: 'editor' })
    check('Admin cannot change anyone else’s role either', a5.status === 403, a5)
    const a4 = await owner.client.call('role-change', { userId: author.id, role: 'editor' })
    check('Super Admin changes Author -> Editor', a4.status === 200, a4)
    check("Target's sessions are revoked on role change", (await authorSession.call('me')).data.signedIn === false)
    await owner.client.call('role-change', { userId: author.id, role: 'author' })
    await loginFull(author)

    // Escalation through Payload's own REST / GraphQL
    for (const s of [author, editor, helper]) {
      const r = await s.client.rest('PATCH', `/api/users/${s.id}`, { role: 'owner', status: 'active', email: 'hijack@example.test', mobileVerified: true })
      const me = await s.client.meUser()
      check(`${s.role}: PATCH own role/status/email over REST has no effect`, me?.role === s.role && me?.email === s.email, [r.status, me?.role])
    }
    const gql = await editor.client.rest('POST', '/api/graphql', { query: `mutation { updateUser(id: ${editor.id}, data: { role: owner }) { role } }` })
    check('Editor: role escalation via GraphQL has no effect', (await editor.client.meUser())?.role === 'editor', gql.data)
    const other = await editor.client.rest('PATCH', `/api/users/${author.id}`, { name: 'Hacked' })
    check("Editor cannot edit another user's profile", other.status === 403 || other.status === 404, other.status)
    const ownerRest = await owner.client.rest('PATCH', `/api/users/${author.id}`, { role: 'admin' })
    const { rows } = await q<{ role: string }>(`SELECT role::text AS role FROM users WHERE id = $1`, [author.id])
    check('Even the owner cannot change roles via raw REST (must use the audited flow)', rows[0].role === 'author', [ownerRest.status, rows[0].role])
    const create = await owner.client.rest('POST', '/api/users', { name: 'Direct', email: 'direct@example.test', role: 'admin' })
    check('Users cannot be created directly (only via invitation)', create.status === 403, create.status)
    const audit = await helper.client.rest('GET', '/api/audit-logs')
    check('SEO Helper cannot read audit logs', audit.status === 403, audit.status)
    const auditOwner = await owner.client.rest('GET', '/api/audit-logs?limit=1')
    check('Owner can read audit logs', auditOwner.status === 200 && auditOwner.data.totalDocs > 0, auditOwner.status)
    const editStaff = await editor.client.call('staff-list')
    check('Editor cannot open staff management', editStaff.status === 403, editStaff)
  }

  /* ---------------------------------------------------------------- 10 */
  phase('10. Content permissions (API and admin-UI permission map)')
  {
    const created = await author.client.rest('POST', '/api/posts?draft=true', {
      title: `Auth test draft ${Date.now()}`,
      content: lexical('Draft body'),
      _status: 'draft',
      author: owner.id,
      seo: { noindex: true, canonicalUrl: 'https://evil.example/' },
    })
    const post = created.data?.doc
    if (post?.id) createdPosts.push(post.id)
    const authorId = typeof post?.author === 'object' ? post?.author?.id : post?.author
    check('Author creates a draft; author field forced to self', created.status === 201 && authorId === author.id, [created.status, authorId])
    check('Author cannot set noindex/canonical on create', post?.seo?.noindex !== true && !post?.seo?.canonicalUrl, post?.seo)
    const pub = await author.client.rest('PATCH', `/api/posts/${post.id}`, { _status: 'published' })
    check('Author cannot publish', pub.status === 403, pub.status)
    const sub = await author.client.rest('PATCH', `/api/posts/${post.id}?draft=true`, { reviewStatus: 'in_review' })
    check('Author submits the draft for review', sub.status === 200 && sub.data.doc?.reviewStatus === 'in_review', sub.status)
    const appr = await author.client.rest('PATCH', `/api/posts/${post.id}?draft=true`, { reviewStatus: 'approved' })
    check('Author cannot mark their own post approved', appr.status === 403, appr.status)
    const helperEdit = await helper.client.rest('PATCH', `/api/posts/${post.id}?draft=true`, { title: 'SEO edit' })
    check('SEO Helper cannot edit posts directly', helperEdit.status === 403, helperEdit.status)
    const ePub = await editor.client.rest('PATCH', `/api/posts/${post.id}`, { _status: 'published' })
    check('Editor publishes the post', ePub.status === 200 && ePub.data.doc?._status === 'published', ePub.status)
    const slug = ePub.data.doc?.slug as string
    const afterPub = await author.client.rest('PATCH', `/api/posts/${post.id}`, { title: 'Changed after publish' })
    check('Author cannot edit once published', afterPub.status === 403 || afterPub.status === 404, afterPub.status)
    const otherPost = await editor.client.rest('POST', '/api/posts?draft=true', { title: `Editor draft ${Date.now()}`, content: lexical('x'), _status: 'draft' })
    if (otherPost.data?.doc?.id) createdPosts.push(otherPost.data.doc.id)
    const notOwn = await author.client.rest('PATCH', `/api/posts/${otherPost.data.doc.id}?draft=true`, { title: 'Hijack' })
    check("Author cannot edit someone else's draft", notOwn.status === 403 || notOwn.status === 404, notOwn.status)
    const anonDraft = await anon.rest('GET', `/api/posts/${otherPost.data.doc.id}?draft=true`)
    check('Visitors cannot read drafts', anonDraft.status === 403 || anonDraft.status === 404, anonDraft.status)

    // SEO helper: suggestions only; live noindex/canonical unchanged until an editor approves.
    const hNo = await helper.client.rest('PATCH', `/api/posts/${post.id}`, { seo: { noindex: true, canonicalUrl: 'https://evil.example/' } })
    check('SEO Helper cannot change live noindex/canonical', hNo.status === 403, hNo.status)
    const sug = await helper.client.rest('POST', '/api/seo-suggestions', {
      post: post.id,
      proposedNoindex: 'noindex',
      proposedCanonicalUrl: 'https://www.example.com/canonical-test',
      status: 'approved',
      suggestedBy: owner.id,
    })
    const sDoc = sug.data?.doc ?? {}
    const sBy = typeof sDoc?.suggestedBy === 'object' ? sDoc?.suggestedBy?.id : sDoc?.suggestedBy
    check('SEO Helper saves a suggestion; status forced to pending and suggestedBy to self', sug.status === 201 && sDoc?.status === 'pending' && sBy === helper.id, [sug.status, sDoc?.status, sBy])
    const selfApprove = await helper.client.rest('PATCH', `/api/seo-suggestions/${sDoc.id}`, { status: 'approved' })
    // Field access strips `status` from the helper's update (or the hook refuses it): either way it stays pending.
    const sNow = await editor.client.rest('GET', `/api/seo-suggestions/${sDoc.id}`)
    check('SEO Helper cannot approve their own suggestion', (selfApprove.status === 403 || selfApprove.status === 200) && sNow.data?.status === 'pending', [selfApprove.status, sNow.data?.status])
    const live = await anon.rest('GET', `/blog/${slug}`)
    const liveHtml = String(live.data)
    check('Live page still indexable before approval', live.status === 200 && !/<meta name="robots" content="noindex/.test(liveHtml), live.status)
    const approve = await editor.client.rest('PATCH', `/api/seo-suggestions/${sDoc.id}`, { status: 'approved' })
    check('Editor approves the suggestion', approve.status === 200 && approve.data.doc?.status === 'approved', approve.status)
    const after = await anon.rest('GET', `/blog/${slug}`)
    const html = String(after.data)
    check('After approval the post is noindex', /<meta name="robots" content="noindex/.test(html), html.match(/<meta name="robots"[^>]*>/)?.[0])
    check('After approval the canonical override is used', html.includes('href="https://www.example.com/canonical-test"'), html.match(/<link rel="canonical"[^>]*>/)?.[0])
    const sm = await anon.rest('GET', '/sitemap.xml')
    check('noindex post removed from the sitemap', !String(sm.data).includes(`/blog/${slug}<`), sm.status)
    const twice = await editor.client.rest('PATCH', `/api/seo-suggestions/${sDoc.id}`, { status: 'rejected' })
    check('A reviewed suggestion cannot be re-reviewed', twice.status === 400 || twice.status === 403, twice.status)

    // Admin-UI permission map (/api/access drives which fields and buttons the admin shows).
    const access = async (s: Staff) => (await s.client.rest('GET', '/api/access')).data
    const [aH, aA, aE, aO] = [await access(helper), await access(author), await access(editor), await access(owner)]
    check('UI map: SEO Helper has no update on posts', !perm(aH, ['collections', 'posts', 'update']))
    check('UI map: SEO Helper can create SEO suggestions', perm(aH, ['collections', 'seo-suggestions', 'create']))
    check('UI map: Author cannot edit noindex', !perm(aA, ['collections', 'posts', 'fields', 'seo', 'fields', 'noindex', 'update']))
    check('UI map: Author cannot edit canonical URL', !perm(aA, ['collections', 'posts', 'fields', 'seo', 'fields', 'canonicalUrl', 'update']))
    check('UI map: Editor can edit noindex', perm(aE, ['collections', 'posts', 'fields', 'seo', 'fields', 'noindex', 'update']))
    check('UI map: nobody can edit user roles through the admin form', !perm(aO, ['collections', 'users', 'fields', 'role', 'update']))
    check('UI map: Users cannot be created in the admin', !perm(aO, ['collections', 'users', 'create']))
    check('UI map: Audit log hidden from Editors', !perm(aE, ['collections', 'audit-logs', 'read']))
    check('UI map: Audit log readable by the Owner', perm(aO, ['collections', 'audit-logs', 'read']))
  }

  /* ---------------------------------------------------------------- 11 */
  phase('11. Password reset keeps MFA; OTP guess and send limits')
  await resetIpLimits()
  {
    const R = new Client('reset')
    const old = editor.client.clone('editor-old')
    const f = await R.call('forgot-password', { email: editor.email })
    const fUnknown = await R.call('forgot-password', { email: 'ghost@example.test' })
    check('Forgot password sends a code to a registered email', f.status === 200, f.data)
    check('Forgot password for an unknown email says "not registered"', fUnknown.status === 404 && fUnknown.data.code === 'not_registered', fUnknown.data)
    const code = await nextCode(editor.email)
    for (let i = 0; i < 4; i++) await R.call('reset-password', { email: editor.email, code: code === '000000' ? '111111' : '000000', password: pw() })
    const fifth = await R.call('reset-password', { email: editor.email, code: code === '000000' ? '111111' : '000000', password: pw() })
    check('5th wrong guess locks this code', fifth.status === 429 && fifth.data.code === 'code_locked', fifth)
    const lockedRight = await R.call('reset-password', { email: editor.email, code, password: pw() })
    check('Correct code no longer accepted after lock', lockedRight.status !== 200, lockedRight)
    await skipCooldown(editor.email)
    await R.call('forgot-password', { email: editor.email })
    const code2 = await nextCode(editor.email)
    const weak = await R.call('reset-password', { email: editor.email, code: code2, password: 'passwordpassword' })
    check('Reset rejects a weak password (code not consumed)', weak.status === 400, weak)
    const newPw = pw()
    const ok = await R.call('reset-password', { email: editor.email, code: code2, password: newPw })
    check('New code works after a lock: nobody is permanently locked out', ok.status === 200, ok)
    const again = await R.call('reset-password', { email: editor.email, code: code2, password: pw() })
    check('Reset code cannot be reused', again.status === 400, again)
    check('Password reset revokes existing sessions', (await old.call('me')).data.signedIn === false)
    editor.password = newPw
    const L = new Client('after-reset')
    const lg = await L.call('login', { email: editor.email, password: newPw })
    check('Password reset does not disable MFA (sign-in still needs a second factor)', lg.data.next === '/auth/mfa', lg.data)
    await nextMail(editor.email).catch(() => undefined) // "password changed" notice

    // Per-email send limit (5 per hour) and that it isn't reset by resends.
    await q(`DELETE FROM ich_auth_rate_events WHERE bucket = 'otp_send_email'`)
    let last = { status: 0, data: {} as Record<string, unknown> }
    for (let i = 0; i < 6; i++) {
      await skipCooldown(author.email)
      last = await R.call('forgot-password', { email: author.email })
    }
    check('6th code to the same email within an hour is refused', last.status === 429, last)
    await markAllMailSeen()

    // Login throttling per account
    await resetIpLimits()
    for (let i = 0; i < 10; i++) await new Client('bf').call('login', { email: helper.email, password: 'wrong-password-xyz-1' })
    const locked = await new Client('bf').call('login', { email: helper.email, password: helper.password })
    check('After 10 failed sign-ins the account is throttled (even with the right password)', locked.status === 429, locked)
    await resetIpLimits()
  }

  phase('12. Email change, disable account, CSRF')
  {
    check('Owner re-authenticates', await reauth(owner))
    const s = await owner.client.call('email-change-start', { email: 'owner2@example.test' })
    check('Email change sends a code to the new address', s.status === 200 && s.data.delivered, s)
    const c = await nextCode('owner2@example.test')
    const done = await owner.client.call('email-change-confirm', { email: 'owner2@example.test', code: c })
    check('Email changed after verifying the new address', done.status === 200 && (await owner.client.meUser())?.email === 'owner2@example.test', done)
    const notice = await nextMail(ownerEmail).catch(() => null)
    check('Old address is notified of the change', Boolean(notice && /changed/i.test(notice.subject)), notice?.subject)
    owner.email = 'owner2@example.test'

    const helperOld = helper.client.clone('helper-old')
    const d = await owner.client.call('user-disable', { userId: helper.id, disabled: true })
    check('Owner disables the SEO Helper', d.status === 200, d)
    check("Disabled user's sessions are revoked", (await helperOld.call('me')).data.signedIn === false)
    const dl = await new Client('disabled').call('login', { email: helper.email, password: helper.password })
    check('Disabled user cannot sign in ("access turned off")', dl.status === 403 && dl.data.code === 'account_disabled', dl)

    const evil = await owner.client.call('logout-everywhere', {}, { origin: 'https://evil.example' })
    check('Auth API rejects a foreign Origin', evil.status === 403, evil)
    const noTok = await owner.client.call('logout-everywhere', {}, { csrf: null })
    check('Auth API rejects a missing CSRF token', noTok.status === 403, noTok)
    const wrongTok = await owner.client.call('logout-everywhere', {}, { csrf: 'x'.repeat(32) })
    check('Auth API rejects a mismatched CSRF token', wrongTok.status === 403, wrongTok)
    const cms = await owner.client.rest('PATCH', `/api/users/${owner.id}`, { name: 'CSRF' }, 'https://evil.example')
    check('CMS REST rejects a cross-site state-changing request', cms.status === 403, cms.status)
    check('Owner still signed in after the forged requests', (await owner.client.call('me')).data.signedIn === true)
  }

  phase('12b. Local owner recovery CLI')
  {
    const before = owner.client.clone('owner-before-recovery')
    const rec = runCli('auth:owner-recovery', '--email', owner.email)
    check('Recovery CLI succeeds for the owner', rec.code === 0, rec.out.slice(-300))
    check("Owner's sessions are revoked", (await before.call('me')).data.signedIn === false)
    const { rows } = await q<{ n: string }>(
      `SELECT ((SELECT count(*) FROM ich_auth_totp WHERE user_id = $1) + (SELECT count(*) FROM ich_auth_recovery_codes WHERE user_id = $1) + (SELECT count(*) FROM ich_auth_passkeys WHERE user_id = $1))::text AS n`,
      [owner.id],
    )
    check('Old authenticator and recovery codes removed', rows[0].n === '0', rows[0].n)
    const L = new Client('after-recovery')
    const lg = await L.call('login', { email: owner.email, password: owner.password })
    check('Owner signs in with password and must enrol MFA again (no dashboard yet)', lg.data.next === '/auth/mfa/setup' && (await L.meUser()) === null, lg.data)
    const { secret, done } = await enrolTotp(L, owner.email)
    check('Owner re-enrols, gets new recovery codes and keeps the Owner role', done.status === 200 && done.data.recoveryCodes?.length === 10 && (await L.meUser())?.role === 'owner', done.status)
    owner.secret = secret
    owner.client = L
    const bad = runCli('auth:owner-recovery', '--email', 'nobody@example.test')
    check('Recovery CLI refuses an unknown email', bad.code !== 0, bad.out.slice(-200))
  }

  /* ---------------------------------------------------------------- 13 */
  phase('13. No secrets in the audit log, database or server log')
  {
    const { rows } = await q<{ t: string }>(`SELECT row_to_json(a)::text AS t FROM audit_logs a WHERE created_at >= $1`, [startedAt])
    const blob = rows.map((r) => r.t).join('\n')
    const leaked = secretsSeen.filter((s) => found(blob, s))
    check(`Audit log (${rows.length} events) contains no codes, passwords, tokens or recovery codes`, leaked.length === 0, leaked.length)
    const events = new Set(rows.map((r) => JSON.parse(r.t).event))
    for (const e of ['owner_setup.completed', 'email_otp.sent', 'email_otp.failed', 'email_otp.verified', 'invitation.created', 'invitation.accepted', 'login.password_ok', 'login.password_failed', 'login.mfa_ok', 'role.changed', 'role.change_rejected', 'password.reset_completed', 'user.disabled']) {
      check(`Audited: ${e}`, events.has(e))
    }
    const { rows: creds } = await q<{ password_hash: string }>(`SELECT password_hash FROM ich_auth_credentials`)
    check('All stored passwords are Argon2id hashes', creds.length > 0 && creds.every((c) => c.password_hash.startsWith('$argon2id$')), creds.length)
    const { rows: users } = await q<{ t: string }>(`SELECT row_to_json(u)::text AS t FROM users u`)
    check('Users table holds no password material', !users.some((u) => /argon2|"hash"|"salt"/.test(u.t)))
    if (process.env.SERVER_LOG) {
      const log = readFileSync(process.env.SERVER_LOG, 'utf8')
      const inLog = secretsSeen.filter((s) => found(log, s))
      check('Server log contains none of the codes, passwords or tokens', inLog.length === 0, inLog.length)
    }
  }
} catch (error) {
  check('Test run completed without an unexpected error', false, error instanceof Error ? `${error.message} cause=${String((error as { cause?: unknown }).cause)}\n${error.stack}` : String(error))
} finally {
  await resetAuthState()
  const b = brandBefore[0]
  if (b) {
    await q(`UPDATE site_settings SET site_name = $1, tagline = $2, default_meta_description = $3, logo_id = $4, color_mode = $5`, [b.site_name, b.tagline, b.default_meta_description, b.logo_id, b.color_mode])
  }
  await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' }).catch(() => undefined)
  await q(`DELETE FROM audit_logs WHERE created_at >= $1`, [startedAt])
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`)
if (failed.length) {
  console.log('\nFailures:')
  for (const f of failed) console.log(` - [${f.section}] ${f.name}${f.detail ? `: ${f.detail}` : ''}`)
}
console.log('Test data removed: the site is back to "no owner yet".')
process.exit(failed.length ? 1 : 0)
