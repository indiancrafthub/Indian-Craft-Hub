/**
 * AI assistant tests: fact guard, text extraction, patches, costs, and the budget ledger
 * (reserve → settle / refund, rate limits) against the local database. No call to Anthropic.
 * The ledger test uses user id -424242 and removes its own rows afterwards.
 *   pnpm test:ai
 */
import assert from 'node:assert/strict'

import { patchFrom } from '@/ai/features'
import { checkFacts, collectText } from '@/ai/guard'
import { accessProblem, AiError, type AiConfig, costUsd, refund, reserve, settle } from '@/ai/service'
import { q } from '@/auth/db'
import type { StaffUser } from '@/auth/roles'

let passed = 0
const failures: string[] = []
const t = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn()
    passed++
    console.log(`PASS ${name}`)
  } catch (e) {
    failures.push(name)
    console.log(`FAIL ${name}\n     ${(e as Error).message}`)
  }
}

const SOURCE = 'Blue pottery from Jaipur uses quartz, not clay. Workshops started in 1866. A small vase costs ₹1,200 at the cooperative.'

await t('guard: faithful text passes', () => assert.deepEqual(checkFacts('Jaipur blue pottery is made from quartz, a craft since 1866.', SOURCE), []))
await t('guard: invented price blocked', () => assert.equal(checkFacts('Vases from just ₹499!', SOURCE)[0].kind, 'number'))
await t('guard: price from the source allowed', () => assert.deepEqual(checkFacts('A small vase costs ₹1,200.', SOURCE), []))
await t('guard: invented rating blocked', () => assert.ok(checkFacts('Rated 4.8/5 by buyers', SOURCE).some((i) => i.kind === 'rating' || i.kind === 'number')))
await t('guard: invented review count blocked', () => assert.ok(checkFacts('Loved in 120 reviews', SOURCE).length > 0))
await t('guard: contact details and markup blocked', () => {
  assert.equal(checkFacts('Write to sales@example.com', SOURCE)[0].kind, 'contact')
  assert.equal(checkFacts('<b>Blue</b> pottery', SOURCE)[0].kind, 'markup')
})
await t('guard: length limit', () => assert.equal(checkFacts('x'.repeat(80), SOURCE, { maxLength: 60 })[0].kind, 'length'))

await t('collectText: reads Lexical and Puck JSON, skips ids/urls', () => {
  const lexical = { root: { children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Hand-thrown pots', format: 0 }] }] } }
  const puck = { content: [{ type: 'Hero', props: { id: 'Hero-1234567890abcdefghij', heading: 'Craft heritage', href: 'https://x.test', image: { url: '/a.png' } } }] }
  const out = collectText([lexical, puck])
  assert.match(out, /Hand-thrown pots/)
  assert.match(out, /Craft heritage/)
  assert.doesNotMatch(out, /Hero-1234|https|\/a\.png/)
})

await t('patchFrom: nested group keeps sibling values', () => {
  const p = patchFrom([{ path: 'seo.metaTitle', value: 'New' }], { seo: { metaTitle: 'Old', focusPhrase: 'pottery' } })
  assert.deepEqual(p, { seo: { metaTitle: 'New', focusPhrase: 'pottery' } })
  assert.deepEqual(patchFrom([{ path: 'alt', value: 'A vase' }], {}), { alt: 'A vase' })
})

await t('cost: per-model token prices', () => {
  assert.equal(costUsd('claude-opus-5-5', 1_000_000, 0), 4)
  assert.equal(costUsd('claude-haiku-5-5', 0, 1_000_000), 0.5)
})

const cfg: AiConfig = { enabled: true, model: 'claude-opus-5-5', effort: 'medium', monthlyBudgetUsd: 1_000_000, perUserDaily: 3, perUserPerMinute: 2, features: ['seo_meta'], roles: ['editor'] }
const user = { id: -424242, role: 'editor', status: 'active' } as unknown as StaffUser

await t('access: role and feature checks', () => {
  assert.match(String(accessProblem({ ...cfg, enabled: false }, user, 'seo_meta')), /switched off/)
  assert.match(String(accessProblem({ ...cfg, roles: ['owner'] }, user, 'seo_meta')), /role|API key/)
  assert.match(String(accessProblem(cfg, user, 'media_alt')), /feature|API key/)
})

try {
  await t('ledger: reserve → settle records the measured cost', async () => {
    const id = await reserve(cfg, user, 'seo_meta', 0.05)
    await settle(id, 'claude-opus-5-5', 1000, 500)
    const r = await q<{ status: string; cost_usd: string }>(`SELECT status, cost_usd FROM ich_ai_usage WHERE id = $1`, [id])
    assert.equal(r.rows[0].status, 'settled')
    assert.equal(Number(r.rows[0].cost_usd), 0.014)
  })
  await t('ledger: refund on failure costs nothing', async () => {
    const id = await reserve(cfg, user, 'seo_meta', 0.05)
    await refund(id, 'test failure')
    const r = await q<{ status: string; cost_usd: string }>(`SELECT status, cost_usd FROM ich_ai_usage WHERE id = $1`, [id])
    assert.deepEqual([r.rows[0].status, Number(r.rows[0].cost_usd)], ['refunded', 0])
  })
  await t('ledger: per-minute limit refuses the third request', async () => {
    await assert.rejects(reserve(cfg, user, 'seo_meta', 0.01), (e: unknown) => e instanceof AiError && e.code === 'rate_limited')
  })
  await t('ledger: budget counts reservations in progress', async () => {
    const used = await q<{ used: string }>(`SELECT coalesce(sum(CASE WHEN status = 'settled' THEN cost_usd WHEN status = 'reserved' THEN reserved_usd ELSE 0 END), 0) used FROM ich_ai_usage WHERE created_at >= date_trunc('month', now())`)
    const tight = { ...cfg, perUserPerMinute: 100, perUserDaily: 100, monthlyBudgetUsd: Number(used.rows[0].used) + 0.02 }
    const held = await reserve(tight, user, 'seo_meta', 0.015) // stays reserved
    await assert.rejects(reserve(tight, user, 'seo_meta', 0.015), (e: unknown) => e instanceof AiError && e.code === 'budget')
    await refund(held, 'test')
    const again = await reserve(tight, user, 'seo_meta', 0.015) // refund released the budget
    await refund(again, 'test')
  })
} finally {
  await q(`DELETE FROM ich_ai_usage WHERE user_id = $1`, [user.id])
}

console.log(`\n${passed} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)
