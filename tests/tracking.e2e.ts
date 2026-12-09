/**
 * End-to-end checks for tracking, consent, the contact form and public bundles, against a
 * production build with the local inspector (nothing is sent to any provider):
 *
 *   $env:ANALYTICS_INSPECT_LOCAL='true'; pnpm exec next start -p 3100     (SMTP → Mailpit)
 *   pnpm test:tracking
 *
 * At 360 px and 390 px: consent banner usable (44 px targets, no sideways scroll), exactly one
 * page_view per load and per client-side route change, "Load more" adds none, the contact form
 * creates exactly one enquiry and one generate_lead event, and public pages load no admin/AI/
 * Lighthouse code. Test enquiries are marked is_test and removed afterwards.
 */
import assert from 'node:assert/strict'

import puppeteer, { type Page } from 'puppeteer-core'

import { q } from '@/auth/db'
import { SERVER_URL } from '@/lib/env'
import { browserPath } from '@/perf/lighthouse'

const BASE = (process.env.TRACKING_BASE || 'http://localhost:3100').replace(/\/$/, '')
const STAMP = `e2e-${Date.now()}`
let passed = 0
const failures: string[] = []
const t = async (name: string, fn: () => Promise<void>) => {
  try {
    await fn()
    passed++
    console.log(`PASS ${name}`)
  } catch (e) {
    failures.push(name)
    console.log(`FAIL ${name}\n     ${(e as Error).message}`)
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const events = (page: Page, name: string) => page.$$eval(`[data-inspector-event="${name}"]`, (els) => els.length)
// Markers of admin-only code. (Next's own bot list contains "Chrome-Lighthouse"; that is not Lighthouse code.)
const FORBIDDEN = [/@anthropic-ai|api\.anthropic\.com/i, /local-lighthouse|lighthouse\/core|chrome-launcher/i, /ai-api\/|AI suggestion panel/, /@measured\/puck|PuckProvider/, /analytics-api\//]

const browser = await puppeteer.launch({ executablePath: browserPath() ?? undefined, headless: true })
try {
  for (const width of [360, 390]) {
    // A fresh context per width: no consent cookie or session storage carried over.
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const scripts: { url: string; at: string; body: string }[] = []
    page.on('response', async (r) => {
      if (r.request().resourceType() === 'script' && r.url().startsWith(BASE)) scripts.push({ url: r.url(), at: page.url(), body: await r.text().catch(() => '') })
    })

    await t(`${width}px: consent banner usable, no sideways scroll`, async () => {
      await page.goto(`${BASE}/blog?ich_inspect=1`, { waitUntil: 'networkidle0' })
      const buttons = await page.$$eval('[role="dialog"] button, [aria-label*="ookie"] button', (bs) => bs.map((b) => ({ t: b.textContent?.trim(), h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width })))
      assert.ok(buttons.length >= 2, `consent buttons found: ${JSON.stringify(buttons)}`)
      for (const b of buttons) assert.ok(b.h >= 44 && b.w >= 44, `${b.t} is ${Math.round(b.w)}×${Math.round(b.h)}`)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      assert.ok(overflow <= 0, `page scrolls sideways by ${overflow}px`)
    })

    await t(`${width}px: no events before consent is given, one page_view after accepting`, async () => {
      const [accept] = await page.$$('xpath/.//button[normalize-space()="Accept all"]')
      assert.ok(accept, 'Accept all button')
      await accept.click()
      await sleep(800)
      assert.equal(await events(page, 'page_view'), 1)
    })

    await t(`${width}px: "Load more" adds no page_view`, async () => {
      const more = await page.$('[data-listing-mode="load-more"] a')
      if (!more) return console.log('     (blog uses pagination or has one page: nothing to load)')
      await more.click()
      await sleep(2000)
      assert.equal(await events(page, 'page_view'), 1)
    })

    await t(`${width}px: client-side route change adds exactly one page_view`, async () => {
      const link = await page.$('main a[href^="/blog/"]')
      assert.ok(link, 'an article link')
      await Promise.all([page.waitForFunction(() => location.pathname.startsWith('/blog/') && location.pathname !== '/blog'), link.click()])
      await sleep(1500)
      assert.equal(await events(page, 'page_view'), 2)
    })

    await t(`${width}px: public pages load no admin, AI, analytics-API or Lighthouse code`, async () => {
      await page.goto(`${BASE}/contact`, { waitUntil: 'networkidle0' })
      const hits = scripts.flatMap((s) => FORBIDDEN.filter((re) => re.test(s.body)).map((re) => `${re} in ${s.url.split('/').pop()} (page ${new URL(s.at).pathname})`))
      assert.deepEqual(hits, [])
    })

    if (width === 390) {
      await t('390px: contact form submits exactly one enquiry and one generate_lead', async () => {
        await page.goto(`${BASE}/contact`, { waitUntil: 'networkidle0' })
        // The test server runs on another port than the origin it was built for (NEXT_PUBLIC_SERVER_URL);
        // present the configured origin on the form POST so the origin check passes as it does in production.
        const configured = new URL(SERVER_URL).origin
        if (configured !== new URL(BASE).origin) {
          await page.setRequestInterception(true)
          page.on('request', (r) => {
            if (r.isInterceptResolutionHandled()) return
            if (r.method() === 'POST' && r.url().includes('/form-api/')) void r.continue({ headers: { ...r.headers(), origin: configured } })
            else void r.continue()
          })
        }
        const form = await page.$('form[data-form-id]')
        assert.ok(form, 'contact form')
        // Passed as a string: the test runner's transpiler would otherwise inject helpers the page lacks.
        await page.evaluate(`(() => {
          const stamp = ${JSON.stringify(STAMP)}
          const f = document.querySelector('form[data-form-id]')
          const set = (el, v) => {
            const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
            el.dispatchEvent(new Event('input', { bubbles: true }))
            el.dispatchEvent(new Event('change', { bubbles: true }))
          }
          for (const el of Array.from(f.querySelectorAll('input, textarea, select'))) {
            if (el.name === '_hp' || el.type === 'hidden' || el.type === 'file' || el.closest('[aria-hidden="true"]')) continue
            if (el instanceof HTMLSelectElement) {
              if (el.options.length > 1) el.selectedIndex = 1
              el.dispatchEvent(new Event('change', { bubbles: true }))
            } else if (el.type === 'checkbox' || el.type === 'radio') {
              if (!el.checked) el.click()
            } else if (el.type === 'email') set(el, stamp + '@example.test')
            else if (el.type === 'tel') set(el, '9876543210')
            else if (el.type === 'number') set(el, '2')
            else if (el.type === 'date') set(el, '2027-01-15')
            else if (el.type === 'url') set(el, 'https://example.test')
            else set(el, el instanceof HTMLTextAreaElement ? 'Automated tracking test ' + stamp + '. Please ignore.' : 'Test ' + stamp)
          }
        })()`)
        await sleep(3500) // forms reject instant (bot-speed) submissions
        const submit = await page.$('form[data-form-id] button[type="submit"]')
        // Double-click on purpose: the form must still create only one enquiry.
        await submit!.click()
        await submit!.click().catch(() => {})
        await sleep(4000)
        const rows = await q<{ n: string; test: boolean }>(`SELECT count(*) n, bool_and(is_test) test FROM ich_form_submissions WHERE data::text LIKE $1`, [`%${STAMP}%`])
        const said = await page.evaluate(`(document.querySelector('form[data-form-id] [role="status"], form[data-form-id] [role="alert"], [id$="-status"]')?.textContent || document.querySelector('main')?.innerText.slice(0, 300) || '').trim()`)
        assert.equal(Number(rows.rows[0].n), 1, `exactly one stored enquiry (page says: ${said})`)
        assert.equal(rows.rows[0].test, true, 'marked as a test entry (excluded from reports)')
        const leads = await page.evaluate(`JSON.parse(sessionStorage.getItem('ich_sent') || '[]').filter((k) => k.startsWith('lead:')).length`)
        assert.equal(leads, 1, 'one generate_lead')
      })
    }
    await context.close()
  }
} finally {
  await browser.close()
  await q(`DELETE FROM ich_form_submissions WHERE data::text LIKE $1`, [`%${STAMP}%`])
}

console.log(`\n${passed} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)
