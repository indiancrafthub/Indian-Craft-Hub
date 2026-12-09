/**
 * Unit tests for the SEO resolvers (pure functions, no DB writes).
 *   pnpm test:seo
 */
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

import { normalizeLhr } from '@/perf/normalize'
import { effectiveRobots } from '@/site-pages/robots'
import { buildPageSchema, ratingDecision } from '@/site-pages/schema'
import { resolveSocial } from '@/site-pages/social'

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

// ---------------------------------------------------------------- ratings
const ok = { itemType: 'Product', name: 'Blue pottery vase', ratingValue: 4.6, ratingCount: 31, reviewCount: 12, ratingsVisible: true }
t('rating: eligible, visible, counted item is emitted', () => {
  const d = ratingDecision(ok, { role: 'standard', pageTitle: 'Vase', itemId: 'x#item' })
  assert.equal(d.emit, true)
  assert.deepEqual((d.markup as { aggregateRating: Record<string, unknown> }).aggregateRating, { '@type': 'AggregateRating', ratingValue: 4.6, bestRating: 5, worstRating: 1, ratingCount: 31, reviewCount: 12 })
})
t('rating: nothing entered → omitted silently, no errors', () => {
  const d = ratingDecision({}, { role: 'home', pageTitle: 'Home', itemId: 'x' })
  assert.equal(d.emit, false)
  assert.equal(d.errors.length, 0)
})
t('rating: numbers on Home without item type → omitted with self-serving explanation', () => {
  const d = ratingDecision({ ratingValue: 5, ratingCount: 100, ratingsVisible: true }, { role: 'home', pageTitle: 'Home', itemId: 'x' })
  assert.equal(d.emit, false)
  assert.match(d.reasons[0], /Home page is not a reviewed item/)
})
t('rating: ineligible type (Organization) refused', () => {
  assert.equal(ratingDecision({ ...ok, itemType: 'Organization' }, { role: 'standard', pageTitle: 'p', itemId: 'x' }).emit, false)
})
t('rating: value outside scale refused', () => {
  const d = ratingDecision({ ...ok, ratingValue: 7 }, { role: 'standard', pageTitle: 'p', itemId: 'x' })
  assert.equal(d.emit, false)
  assert.ok(d.errors.some((e) => /outside/.test(e)))
})
t('rating: missing counts are never treated as zero', () => {
  const d = ratingDecision({ ...ok, ratingCount: null, reviewCount: null }, { role: 'standard', pageTitle: 'p', itemId: 'x' })
  assert.equal(d.emit, false)
  assert.ok(d.errors.some((e) => /never treated as 0/.test(e)))
})
t('rating: zero ratings refused', () => {
  assert.equal(ratingDecision({ ...ok, ratingCount: 0, reviewCount: 0 }, { role: 'standard', pageTitle: 'p', itemId: 'x' }).emit, false)
})
t('rating: fractional count refused', () => {
  assert.equal(ratingDecision({ ...ok, ratingCount: 2.5 }, { role: 'standard', pageTitle: 'p', itemId: 'x' }).emit, false)
})
t('rating: hidden ratings refused', () => {
  assert.equal(ratingDecision({ ...ok, ratingsVisible: false }, { role: 'standard', pageTitle: 'p', itemId: 'x' }).emit, false)
})
t('schema: rating appears once, linked from the page; no duplicate ids', () => {
  const s = buildPageSchema({ role: 'standard', title: 'Vase', path: '/vase', siteName: 'ICH', origin: 'https://x.test', faq: [], rating: ok, breadcrumbs: [{ name: 'Home', href: '/' }, { name: 'Vase', href: '/vase' }] })
  const ids = (s.json['@graph'] as { '@id': string }[]).map((n) => n['@id'])
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(s.types.filter((x) => x === 'Product').length, 1)
  assert.equal(s.problems.length, 0)
})
t('schema: contact page with ratings filled but no item type emits no rating', () => {
  const s = buildPageSchema({ role: 'contact', title: 'Contact', path: '/contact', siteName: 'ICH', origin: 'https://x.test', faq: [], breadcrumbs: null, rating: { ratingValue: 5, ratingCount: 3, ratingsVisible: true } })
  assert.ok(!JSON.stringify(s.json).includes('AggregateRating'))
  assert.ok(s.types.includes('ContactPage'))
})
t('schema: type override changes the page entity', () => {
  const s = buildPageSchema({ role: 'standard', title: 'About us', path: '/about-us', siteName: 'ICH', origin: 'https://x.test', faq: [], breadcrumbs: null, schemaType: 'AboutPage' })
  assert.ok(s.types.includes('AboutPage'))
})

// ---------------------------------------------------------------- robots
const r = (o: Partial<Parameters<typeof effectiveRobots>[0]>) => effectiveRobots({ envNoindex: false, path: '/x', ...o })
t('robots: inherit → site default index/follow', () => {
  const e = r({ index: 'inherit', follow: 'inherit' })
  assert.equal(e.index, true)
  assert.equal(e.follow, true)
  assert.match(e.indexReason, /site default/)
})
t('robots: inherit follows a noindex site default', () => assert.equal(r({ index: 'inherit', siteIndex: 'noindex' }).index, false))
t('robots: page override wins over site default', () => {
  const e = r({ index: 'index', siteIndex: 'noindex', follow: 'nofollow' })
  assert.equal(e.index, true)
  assert.equal(e.follow, false)
  assert.match(e.indexReason, /page override/)
})
t('robots: environment noindex beats everything, with reason', () => {
  const e = r({ index: 'index', envNoindex: true, envReason: 'local or staging host' })
  assert.equal(e.index, false)
  assert.match(e.indexReason, /local or staging/)
})
t('robots: legacy post noindex checkbox still respected', () => assert.equal(r({ legacyNoindex: true }).index, false))
t('robots: noindex on a robots.txt-blocked path warns', () => assert.equal(r({ index: 'noindex', path: '/preview/pages/1' }).warnings.length, 1))

// ---------------------------------------------------------------- social
const base = { kind: 'page' as const, title: 'Contact', composedTitle: 'Contact | ICH', path: '/contact', origin: 'https://x.test', siteName: 'ICH', media: {}, seo: {} }
t('social: fallbacks with sources', () => {
  const s = resolveSocial({ ...base, siteDescription: 'Crafts of India' })
  assert.equal(s.og.title.value, 'Contact')
  assert.equal(s.description.source, 'Site default description')
  assert.equal(s.canonical.value, 'https://x.test/contact')
  assert.equal(s.twitter.card.value, 'summary')
  assert.equal(s.og.type.value, 'website')
})
t('social: OG image list order, alt fallback and twitter inherits first image', () => {
  const media = { '1': { id: 1, url: '/m/a.webp', alt: 'A', width: 1200, height: 630 }, '2': { id: 2, url: '/m/b.webp', alt: 'B' } }
  const s = resolveSocial({ ...base, media, seo: { ogImages: [{ image: 2, alt: '' }, { image: 1, alt: 'Custom' }] } })
  assert.deepEqual(s.og.images.value.map((i) => [i.url, i.alt]), [['https://x.test/m/b.webp', 'B'], ['https://x.test/m/a.webp', 'Custom']])
  assert.equal(s.twitter.image.value?.url, 'https://x.test/m/b.webp')
  assert.equal(s.twitter.card.value, 'summary_large_image')
})
t('social: explicit twitter fields win', () => {
  const s = resolveSocial({ ...base, seo: { twitterTitle: 'TT', twitterCard: 'summary', ogTitle: 'OG' } })
  assert.equal(s.twitter.title.value, 'TT')
  assert.equal(s.og.title.value, 'OG')
  assert.equal(s.twitter.card.value, 'summary')
})

// ---------------------------------------------------------------- Lighthouse normalisation
if (existsSync('.verify/lhr.json')) {
  const lhr = JSON.parse(readFileSync('.verify/lhr.json', 'utf-8'))
  t('perf: categories rendered from the report (including unknown ones)', () => {
    const n = normalizeLhr(lhr, { source: 'local-lighthouse', device: 'mobile' })
    assert.deepEqual(n.categories.map((c) => c.id), Object.keys(lhr.categories))
    assert.equal(n.metrics.length, 5)
    assert.ok(n.findings.length <= 3)
  })
  t('perf: missing metric stays null, never zero', () => {
    const copy = structuredClone(lhr)
    delete copy.audits['speed-index']
    const n = normalizeLhr(copy, { source: 'local-lighthouse', device: 'mobile' })
    assert.equal(n.metrics.find((m) => m.id === 'SI')?.value, null)
  })
}

console.log(`\n${passed} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)
