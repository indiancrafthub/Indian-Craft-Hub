/**
 * Staff API for the AI assistant: status, suggest (preview), apply, undo, discard.
 * Every POST needs the double-submit CSRF token and our Origin. Suggestions are stored as proposals;
 * applying writes with the person's own permissions (a new draft for Pages and Posts, never a publish).
 */
import { NextResponse } from 'next/server'
import type { Payload } from 'payload'

import { aiConfig, AiError, accessProblem, apiKeyPresent, monthSpend, runAi } from '@/ai/service'
import { buildFeature, type Change, patchFrom } from '@/ai/features'
import { audit } from '@/auth/audit'
import { COOKIES, CSRF_HEADER, SITE_ORIGIN } from '@/auth/config'
import { q } from '@/auth/db'
import { readCookie } from '@/auth/request'
import type { StaffUser } from '@/auth/roles'
import { AI_FEATURES, type AiFeature } from '@/globals/AiSettings'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })
const fail = (error: string, status = 400, code = 'error') => json({ error, code }, status)
const FEATURES = AI_FEATURES.map((f) => f.value) as string[]
const DRAFTED = new Set(['pages', 'posts'])
type Proposal = { id: string; user_id: number; feature: AiFeature; collection: string | null; doc_id: number | null; before: Record<string, unknown> | null; after: Change[] | null; status: string }

async function staff(request: Request): Promise<{ user: StaffUser; payload: Payload } | null> {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: request.headers })
  const u = user as unknown as StaffUser | null
  return u && u.status === 'active' ? { user: u, payload } : null
}

async function loadProposal(id: number, user: StaffUser) {
  const r = await q<Proposal>(`SELECT id, user_id, feature, collection, doc_id, before, after, status FROM ich_ai_proposals WHERE id = $1`, [id])
  const p = r.rows[0]
  if (!p) throw new AiError('Suggestion not found.', 404)
  if (p.user_id !== user.id && !['owner', 'admin'].includes(user.role)) throw new AiError('This suggestion belongs to someone else.', 403)
  return p
}

async function write(payload: Payload, user: StaffUser, p: Proposal, values: { path: string; value: unknown }[]) {
  const collection = p.collection as 'pages' | 'posts' | 'forms' | 'media'
  const current = (await payload.findByID({ collection, id: p.doc_id!, depth: 0, draft: DRAFTED.has(collection), overrideAccess: false, user: user as never })) as unknown as Record<string, unknown>
  await payload.update({ collection, id: p.doc_id!, data: patchFrom(values, current) as never, depth: 0, overrideAccess: false, user: user as never, ...(DRAFTED.has(collection) ? { draft: true } : {}) })
  return current
}

const valueAt = (obj: unknown, path: string) => path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj)

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const csrfCookie = readCookie(request.headers, COOKIES.csrf)
  if (request.headers.get('origin') !== SITE_ORIGIN || !csrfCookie || request.headers.get(CSRF_HEADER) !== csrfCookie) return fail('Security check failed. Reload the page and try again.', 403, 'csrf')
  const ctx = await staff(request)
  if (!ctx) return fail('Sign in first.', 401)
  const { user, payload } = ctx
  const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>

  try {
    switch (action) {
      case 'status': {
        const cfg = await aiConfig()
        const allowed = Object.fromEntries(FEATURES.map((f) => [f, accessProblem(cfg, user, f as AiFeature)]))
        const spend = ['owner', 'admin'].includes(user.role) ? await monthSpend() : null
        return json({ enabled: cfg.enabled, keyPresent: apiKeyPresent(), model: cfg.model, allowed, spend, budget: spend ? cfg.monthlyBudgetUsd : null })
      }

      case 'suggest': {
        const feature = String(body.feature)
        if (!FEATURES.includes(feature)) return fail('Unknown AI feature.')
        const built = await buildFeature(feature as AiFeature, payload, user, body).catch((e: Error) => {
          throw e instanceof AiError ? e : new AiError(/not found|forbidden|not allowed/i.test(e.message) ? 'You cannot open this item.' : e.message, 403)
        })
        const r = await runAi<Record<string, unknown>>({ feature: feature as AiFeature, user, system: built.system, content: built.content, schema: built.schema, maxTokens: built.maxTokens })
        const { changes, notes } = built.toProposal(r.data)
        const ins = await q<{ id: string }>(
          `INSERT INTO ich_ai_proposals (user_id, feature, collection, doc_id, after, notes, usage_id, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [user.id, feature, built.collection, built.docId, JSON.stringify(changes), JSON.stringify(notes ?? null), r.usageId, changes.length ? 'proposed' : 'discarded'],
        )
        return json({ id: Number(ins.rows[0].id), changes, notes, model: r.model, costUsd: Number(r.costUsd.toFixed(5)) })
      }

      case 'apply': {
        const p = await loadProposal(Number(body.id), user)
        if (p.status !== 'proposed') return fail(p.status === 'applied' ? 'This suggestion was already applied.' : 'This suggestion can no longer be applied.', 409)
        const accept = new Set(Array.isArray(body.paths) ? (body.paths as string[]) : [])
        const chosen = (p.after ?? []).filter((c) => accept.has(c.path))
        if (!chosen.length) return fail('Choose at least one change to apply.')
        const blocked = chosen.filter((c) => c.issues.length)
        if (blocked.length) return fail(`Not applied: ${blocked.map((c) => c.label).join(', ')} contains figures or details not found in the content. Edit it by hand instead.`, 422, 'fact_check')
        const local = body.mode === 'local' // Studio applies into its unsaved editor state and saves with the page.
        const current = local ? null : await write(payload, user, p, chosen.map((c) => ({ path: c.path, value: c.after })))
        const before = Object.fromEntries(chosen.map((c) => [c.path, local ? (c.before ?? null) : (valueAt(current, c.path) ?? null)]))
        await q(`UPDATE ich_ai_proposals SET status = 'applied', before = $2, after = $3, applied_at = now() WHERE id = $1`, [p.id, JSON.stringify(before), JSON.stringify(chosen)])
        await audit({ event: 'ai.applied', outcome: 'success', actorId: user.id, details: { feature: p.feature, collection: p.collection, doc: p.doc_id, fields: chosen.map((c) => c.path).join(','), mode: local ? 'editor' : 'saved-as-draft' } })
        return json({ ok: true, applied: chosen.map((c) => ({ path: c.path, value: c.after })), before, draft: DRAFTED.has(p.collection ?? '') })
      }

      case 'undo': {
        const p = await loadProposal(Number(body.id), user)
        if (p.status !== 'applied' || !p.before) return fail('Only an applied suggestion can be undone.', 409)
        const entries = Object.entries(p.before).map(([path, value]) => ({ path, value }))
        if (body.mode !== 'local') {
          const collection = p.collection as 'pages' | 'posts' | 'forms' | 'media'
          const now = (await payload.findByID({ collection, id: p.doc_id!, depth: 0, draft: DRAFTED.has(collection), overrideAccess: false, user: user as never })) as unknown as Record<string, unknown>
          const changedSince = (p.after ?? []).filter((c) => (valueAt(now, c.path) ?? '') !== c.after)
          if (changedSince.length && !body.force) return fail(`${changedSince.map((c) => c.label).join(', ')} was edited after the suggestion was applied. Undo anyway?`, 409, 'changed_since')
          await write(payload, user, p, entries)
        }
        await q(`UPDATE ich_ai_proposals SET status = 'undone', undone_at = now() WHERE id = $1`, [p.id])
        await audit({ event: 'ai.applied', outcome: 'info', actorId: user.id, details: { feature: p.feature, collection: p.collection, doc: p.doc_id, action: 'undo' } })
        return json({ ok: true, restored: entries })
      }

      case 'discard': {
        const p = await loadProposal(Number(body.id), user)
        if (p.status === 'proposed') await q(`UPDATE ich_ai_proposals SET status = 'discarded' WHERE id = $1`, [p.id])
        return json({ ok: true })
      }

      default:
        return fail('Unknown action.', 404)
    }
  } catch (e) {
    if (e instanceof AiError) return fail(e.message, e.status, e.code)
    return fail((e as Error).message || 'Something went wrong.', 500)
  }
}
