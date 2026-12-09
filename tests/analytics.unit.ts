/**
 * Unit tests for Analytics & Tracking (pure logic; no provider calls, no DB writes).
 *   pnpm test:analytics
 */
import assert from 'node:assert/strict'

import { conversionId, verifyConversionId } from '@/analytics/conversion'
import { EVENT_MAP, redactText, safeUrl, sanitizeEvent } from '@/analytics/events'
import { parseSnippet, validateId } from '@/analytics/ids'
import { buildUtm, compare, cruxToField, dateRange, declining, landingTable, nearFirstPage, pageState } from '@/analytics/transform'

let passed = 0
const failures: string[] = []
const t = (name: string, fn: () => void) => {
  try {
    fn()
    passed++
    console.log(`PASS ${name}`)
  } catch (e) {
    failures.push(name)
    console.log(`FAIL ${name}\n     ${(e as Error).message}`)
  }
}

// ---------------------------------------------------------------- IDs and snippets
t('ids: valid formats accepted', () => {
  assert.equal(validateId('ga4', 'G-ABC123XYZ9'), true)
  assert.equal(validateId('gtm', 'GTM-ABCD123'), true)
  assert.equal(validateId('metaPixel', '1234567890123456'), true)
  assert.equal(validateId('ga4Property', '412345678'), true)
})
t('ids: helpful errors for mixed-up IDs', () => {
  assert.match(String(validateId('ga4', 'UA-12345-1')), /Universal Analytics/)
  assert.match(String(validateId('ga4', 'GTM-ABCD123')), /Tag Manager/)
  assert.match(String(validateId('ga4Property', 'G-ABC123XYZ9')), /Property details/)
})
t('snippet: gtag snippet → GA4 ID only, code never kept', () => {
  const r = parseSnippet(`<script async src="https://www.googletagmanager.com/gtag/js?id=G-ZX12AB34CD"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-ZX12AB34CD');</script>`)
  assert.deepEqual(r.detected.map((d) => [d.provider, d.id]), [['ga4', 'G-ZX12AB34CD']])
})
t('snippet: GTM + Meta pixel + verification + UA warning', () => {
  const r = parseSnippet(`(window,document,'script','dataLayer','GTM-K9X8Y7Z'); fbq('init', '987654321012345'); <meta name="google-site-verification" content="abcDEF1234567890_-xyz" /> UA-1234567-1`)
  assert.deepEqual(r.detected.map((d) => d.provider).sort(), ['googleVerification', 'gtm', 'metaPixel'])
  assert.ok(r.warnings.some((w) => /Universal Analytics/.test(w)))
})
t('snippet: nothing found → explanation', () => assert.equal(parseSnippet('hello').warnings.length, 1))

// ---------------------------------------------------------------- privacy
t('privacy: emails, phone numbers and tokens redacted', () => {
  assert.equal(redactText('mail me at a.b@example.com or +91 98765 43210'), 'mail me at [email] or [number]')
  assert.equal(redactText('token abcdefghijklmnopqrstuvwxyz123456'), 'token [redacted]')
})
t('privacy: only UTM and page query parameters survive', () => {
  assert.equal(safeUrl('https://x.test/contact?email=a%40b.com&token=abc&utm_source=instagram&page=2#top'), 'https://x.test/contact?utm_source=instagram&page=2')
})
t('privacy: unknown events and parameters are dropped', () => {
  assert.equal(sanitizeEvent('purchase', { value: 1 }), null)
  const e = sanitizeEvent('generate_lead', { form_id: 'f1', email: 'a@b.com', message: 'hi', transaction_id: 'ICH-1' })!
  assert.deepEqual(Object.keys(e.params).sort(), ['form_id', 'transaction_id'])
})
t('events: every event documents trigger, params and de-duplication', () => {
  for (const [k, v] of Object.entries(EVENT_MAP)) assert.ok(v.trigger && v.params.length && v.dedupe, k)
  assert.equal(EVENT_MAP.generate_lead.conversion, true)
  assert.equal(EVENT_MAP.page_view.conversion, false)
})

// ---------------------------------------------------------------- reports
t('range: 28 days ending yesterday, previous period of equal length', () => {
  const r = dateRange('28d', { today: new Date('2026-12-09T10:00:00Z') })
  assert.deepEqual(r, { start: '2026-11-11', end: '2026-12-08', prevStart: '2026-10-14', prevEnd: '2026-11-10', days: 28 })
})
t('range: custom validation', () => {
  assert.throws(() => dateRange('custom', { start: '2026-12-05', end: '2026-12-01', today: new Date('2026-12-09') }), /before/)
})
const row = (k: string, clicks: number, impressions: number, position: number) => ({ keys: [k], clicks, impressions, ctr: impressions ? clicks / impressions : 0, position })
t('compare: 12.0 → 8.0 is an improvement of +4.0', () => {
  const [r] = compare([row('pottery', 10, 100, 8)], [row('pottery', 4, 90, 12)])
  assert.equal(r.positionChange, 4)
  assert.equal(r.prev?.position, 12)
  assert.equal(r.clicksChange, 6)
})
t('compare: a row missing in the previous period is not zero', () => {
  const [r] = compare([row('new keyword', 1, 20, 15)], [])
  assert.equal(r.prev, null)
  assert.equal(r.positionChange, null)
  assert.equal(r.clicksChange, null)
})
t('near first page: positions 11–20 sorted by impressions', () => {
  const rows = compare([row('a', 0, 50, 11.2), row('b', 0, 500, 19.9), row('c', 0, 900, 9.9), row('d', 0, 800, 20.4)], [])
  assert.deepEqual(nearFirstPage(rows).map((r) => r.keys[0]), ['b', 'a'])
})
t('declining: only rows present in both periods that lost clicks', () => {
  const rows = compare([row('/a', 2, 10, 5), row('/b', 9, 10, 5), row('/c', 0, 5, 5)], [row('/a', 8, 10, 5), row('/b', 3, 10, 5)])
  assert.deepEqual(declining(rows).map((r) => r.keys[0]), ['/a'])
})
t('landing: three sources stay separate; disconnected source is null, not 0', () => {
  const rows = landingTable([{ path: '/contact', clicks: 12 }], null, [{ path: '/contact', count: 2 }])
  assert.deepEqual(rows[0], { path: '/contact', gscClicks: 12, ga4Sessions: null, enquiries: 2 })
})
t('crux: insufficient field data when no metrics', () => assert.deepEqual(cruxToField({}, 'url'), { insufficient: true, scope: 'url' }))
t('crux: p75 with ratings and collection period', () => {
  const f = cruxToField({ record: { key: { formFactor: 'PHONE' }, metrics: { largest_contentful_paint: { percentiles: { p75: 2600 } }, cumulative_layout_shift: { percentiles: { p75: '0.05' } } }, collectionPeriod: { firstDate: { year: 2026, month: 11, day: 1 }, lastDate: { year: 2026, month: 11, day: 28 } } } }, 'origin') as Exclude<ReturnType<typeof cruxToField>, { insufficient: true }>
  assert.equal(f.LCP.rating, 'needs-improvement')
  assert.equal(f.INP.p75, null)
  assert.equal(f.CLS.rating, 'good')
  assert.deepEqual(f.period, { first: '2026-11-01', last: '2026-11-28' })
})
t('page state: every state explicit', () => {
  assert.equal(pageState({ published: false, connected: true, rows: 3, impressions: 9 }), 'unpublished')
  assert.equal(pageState({ published: true, connected: false, rows: null, impressions: null }), 'disconnected')
  assert.equal(pageState({ published: true, connected: true, error: { kind: 'permission' }, rows: null, impressions: null }), 'permission')
  assert.equal(pageState({ published: true, connected: true, rows: null, impressions: null }), 'insufficient')
  assert.equal(pageState({ published: true, connected: true, rows: 0, impressions: 0 }), 'zero')
  assert.equal(pageState({ published: true, connected: true, rows: 4, impressions: 40 }), 'data')
})

// ---------------------------------------------------------------- UTM and conversions
t('utm: preset values normalised', () => {
  const r = buildUtm('https://example.com/blog/pottery', { source: 'instagram', medium: 'social', campaign: 'Diwali 2026!', content: 'Story 1' })
  assert.equal('url' in r && r.url, 'https://example.com/blog/pottery?utm_source=instagram&utm_medium=social&utm_campaign=diwali-2026&utm_content=story-1')
})
t('utm: personal data refused', () => assert.ok('error' in buildUtm('https://example.com/', { source: 'whatsapp', medium: 'messaging', campaign: 'call 9876543210' })))
t('conversion id: verifiable, not forgeable', () => {
  const id = conversionId('some-token')
  assert.ok(verifyConversionId(id))
  assert.equal(verifyConversionId(id.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'))), null)
  assert.equal(verifyConversionId('0123456789abcdef.0123456789abcdef'), null)
})

console.log(`\n${passed} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)
