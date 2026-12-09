/**
 * Regression test for the "disappearing dropdown" bug: in the Payload admin each field animated in
 * with `animation-fill-mode: both`, leaving a transform that made every field its own stacking
 * context, so an open select menu was painted underneath the next field.
 *
 * Opens every react-select on a Page and a Post edit screen (read-only: nothing is saved) at
 * 1280px and 390px and asserts, for every option, that the element on top at the option's centre
 * is the option itself (the whole list is visible above sibling panels) and that Escape closes it.
 *
 *   pnpm test:dropdowns           (needs the dev server on :3000; uses Edge or Chrome headless)
 */
import assert from 'node:assert/strict'

import puppeteer from 'puppeteer-core'

import { COOKIES } from '@/auth/config'
import { q } from '@/auth/db'
import { createSession } from '@/auth/sessions'
import { getPayloadClient } from '@/lib/payload'
import { browserPath } from '@/perf/lighthouse'

const BASE = process.env.BASE || 'http://localhost:3000'
const payload = await getPayloadClient()
const email = 'e2e-dropdown-admin@example.test'
let user = (await payload.find({ collection: 'users', where: { email: { equals: email } }, limit: 1, overrideAccess: true })).docs[0]
if (!user)
  user = await payload.create({
    collection: 'users',
    overrideAccess: true,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: { name: 'Dropdown test', email, mobile: `+9190000${Math.floor(Math.random() * 90000 + 10000)}`, mobileVerified: false, role: 'admin', status: 'active', emailVerifiedAt: new Date().toISOString() } as any,
  })
let token = ''
// eslint-disable-next-line @typescript-eslint/no-explicit-any
await createSession({ set: (n: string, v: string) => n === COOKIES.session && (token = v), clear: () => {} } as any, user.id, 'full', { ip: '127.0.0.1', userAgent: 'dropdown-test' } as any)

const page1 = (await payload.find({ collection: 'pages', limit: 1, depth: 0, overrideAccess: true })).docs[0]
const post1 = (await payload.find({ collection: 'posts', limit: 1, depth: 0, overrideAccess: true })).docs[0]
const browser = await puppeteer.launch({ executablePath: browserPath()!, headless: true, args: ['--no-first-run'] })
let failures = 0
try {
  for (const [label, url] of [
    ['page', `${BASE}/admin/collections/pages/${page1.id}`],
    ['post', `${BASE}/admin/collections/posts/${post1.id}`],
  ] as const) {
    for (const width of [1280, 390]) {
      const tab = await browser.newPage()
      await tab.setViewport({ width, height: 900 })
      await tab.setCookie({ name: COOKIES.session, value: token, domain: 'localhost', path: '/', httpOnly: true })
      await tab.goto(url, { waitUntil: 'networkidle2', timeout: 120_000 })
      await tab.waitForSelector('.rs__control', { timeout: 60_000 })
      const count = await tab.$$eval('.field-type.select .rs__control', (els) => els.length)
      assert.ok(count >= 4, `expected at least 4 selects on the ${label}, found ${count}`)
      for (let i = 0; i < count; i++) {
        const c = (await tab.$$('.field-type.select .rs__control'))[i]
        await c.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const fieldLabel = await c.evaluate((el) => el.closest('.field-type')?.querySelector('label')?.textContent?.trim() ?? '?')
        await c.click()
        await tab.waitForSelector('.rs__menu .rs__option', { timeout: 5000 })
        // The menu list scrolls within itself; check each option after scrolling it into the list's view.
        const result = await tab.evaluate(() => {
          const opts = [...document.querySelectorAll<HTMLElement>('.rs__menu .rs__option')]
          const hidden: string[] = []
          for (const o of opts) {
            o.scrollIntoView({ block: 'nearest' })
            const r = o.getBoundingClientRect()
            const inViewport = r.top >= 0 && r.bottom <= window.innerHeight + 1
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            if (!inViewport || !top || !(o === top || o.contains(top))) hidden.push(o.textContent ?? '')
          }
          return { total: opts.length, hidden }
        })
        await tab.keyboard.press('Escape')
        const open = await tab.$('.rs__menu')
        const msg = `${label} @${width}px · ${fieldLabel}: ${result.total} options, ${result.hidden.length} hidden${result.hidden.length ? ` (${result.hidden.join(', ')})` : ''}${open ? ' · menu did not close on Escape' : ''}`
        if (result.hidden.length || open || result.total === 0) {
          failures++
          console.log(`FAIL ${msg}`)
        } else console.log(`PASS ${msg}`)
      }
      await tab.close()
    }
  }
} finally {
  await browser.close()
  await q(`DELETE FROM ich_auth_sessions WHERE user_id = $1`, [user.id])
  await payload.delete({ collection: 'users', id: user.id, overrideAccess: true })
}
console.log(failures ? `\n${failures} dropdown(s) failed` : '\nAll dropdowns fully visible and keyboard-closable.')
process.exit(failures ? 1 : 0)
