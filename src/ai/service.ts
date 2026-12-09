/**
 * Shared AI service (server only). One place for: settings, role and feature checks, rate limits,
 * the monthly budget (reserve before the call, settle on the measured usage, refund on failure) and
 * the Anthropic call itself. The API key comes from the server environment and never reaches the
 * browser; prompts carry only the content needed for the suggestion.
 */
import Anthropic from '@anthropic-ai/sdk'

import { q, tx } from '@/auth/db'
import type { StaffUser } from '@/auth/roles'
import type { AiFeature } from '@/globals/AiSettings'
import { getPayloadClient } from '@/lib/payload'

/** USD per million tokens (input, output). Cache reads are cheaper; we bill them at the input rate to stay conservative. */
export const PRICES: Record<string, { in: number; out: number }> = {
  'claude-opus-5-5': { in: 4, out: 20 },
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-sonnet-5': { in: 2, out: 10 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
  'claude-opus-4-8': { in: 5, out: 25 },
}
const priceOf = (model: string) => PRICES[model] ?? { in: 5, out: 25 }
export const costUsd = (model: string, input: number, output: number) => (input * priceOf(model).in + output * priceOf(model).out) / 1_000_000

export class AiError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = 'ai_error',
  ) {
    super(message)
  }
}

export type AiConfig = { enabled: boolean; model: string; effort: 'low' | 'medium' | 'high'; monthlyBudgetUsd: number; perUserDaily: number; perUserPerMinute: number; features: AiFeature[]; roles: string[] }

export async function aiConfig(): Promise<AiConfig> {
  const payload = await getPayloadClient()
  const s = (await payload.findGlobal({ slug: 'ai-settings', depth: 0, overrideAccess: true })) as Partial<AiConfig>
  return {
    enabled: Boolean(s.enabled),
    model: s.model || 'claude-opus-5-5',
    effort: (s.effort as AiConfig['effort']) || 'medium',
    monthlyBudgetUsd: Number(s.monthlyBudgetUsd ?? 10),
    perUserDaily: Number(s.perUserDaily ?? 30),
    perUserPerMinute: Number(s.perUserPerMinute ?? 4),
    features: (s.features as AiFeature[]) ?? [],
    roles: (s.roles as string[]) ?? [],
  }
}

export const apiKeyPresent = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)

export async function monthSpend() {
  const r = await q<{ settled: string; reserved: string }>(
    `SELECT coalesce(sum(cost_usd) FILTER (WHERE status = 'settled'), 0) settled, coalesce(sum(reserved_usd) FILTER (WHERE status = 'reserved'), 0) reserved
       FROM ich_ai_usage WHERE created_at >= date_trunc('month', now())`,
  )
  return { settled: Number(r.rows[0].settled), reserved: Number(r.rows[0].reserved) }
}

/** Why this person may not use this feature right now, or null. Checks settings, key, role and feature. */
export function accessProblem(cfg: AiConfig, user: StaffUser, feature: AiFeature): string | null {
  if (!cfg.enabled) return 'The AI assistant is switched off (Settings → AI assistant).'
  if (!apiKeyPresent()) return 'The server has no Anthropic API key (ANTHROPIC_API_KEY).'
  if (!cfg.roles.includes(user.role)) return 'Your role is not allowed to use the AI assistant.'
  if (!cfg.features.includes(feature)) return 'This AI feature is switched off.'
  return null
}

/**
 * Reserve the worst-case cost before calling the model, under an advisory lock so concurrent
 * requests cannot overspend the budget together. Also enforces the per-person rate limits.
 */
export async function reserve(cfg: AiConfig, user: StaffUser, feature: AiFeature, estimate: number): Promise<number> {
  return tx(async (db) => {
    await db.query(`SELECT pg_advisory_xact_lock(hashtext('ich_ai_budget'))`)
    const rate = await db.query<{ per_minute: string; per_day: string }>(
      `SELECT count(*) FILTER (WHERE created_at > now() - interval '1 minute') AS per_minute, count(*) FILTER (WHERE created_at > now() - interval '1 day') AS per_day FROM ich_ai_usage WHERE user_id = $1`,
      [user.id],
    )
    if (Number(rate.rows[0].per_minute) >= cfg.perUserPerMinute) throw new AiError('Too many AI requests in the last minute. Wait a moment and try again.', 429, 'rate_limited')
    if (Number(rate.rows[0].per_day) >= cfg.perUserDaily) throw new AiError('You have reached today’s AI request limit.', 429, 'rate_limited')
    const s = await db.query<{ used: string }>(
      `SELECT coalesce(sum(CASE WHEN status = 'settled' THEN cost_usd WHEN status = 'reserved' THEN reserved_usd ELSE 0 END), 0) used FROM ich_ai_usage WHERE created_at >= date_trunc('month', now())`,
    )
    if (Number(s.rows[0].used) + estimate > cfg.monthlyBudgetUsd) throw new AiError(`This month’s AI budget ($${cfg.monthlyBudgetUsd.toFixed(2)}) would be exceeded. The Owner can raise it in Settings → AI assistant.`, 402, 'budget')
    const r = await db.query<{ id: string }>(`INSERT INTO ich_ai_usage (user_id, feature, model, reserved_usd) VALUES ($1, $2, $3, $4) RETURNING id`, [user.id, feature, cfg.model, estimate.toFixed(6)])
    return Number(r.rows[0].id)
  })
}

export const settle = (id: number, model: string, input: number, output: number) =>
  q(`UPDATE ich_ai_usage SET status = 'settled', model = $2, input_tokens = $3, output_tokens = $4, cost_usd = $5, settled_at = now() WHERE id = $1`, [id, model, input, output, costUsd(model, input, output).toFixed(6)])
export const refund = (id: number, error: string) => q(`UPDATE ich_ai_usage SET status = 'refunded', cost_usd = 0, error = $2, settled_at = now() WHERE id = $1`, [id, error.slice(0, 300)])

/** Stale reservations (crashed request) are refunded so they stop blocking the budget. */
export const releaseStaleReservations = () => q(`UPDATE ich_ai_usage SET status = 'refunded', error = 'Reservation expired', settled_at = now() WHERE status = 'reserved' AND created_at < now() - interval '15 minutes'`)

let client: Anthropic | null = null
const anthropic = () => (client ??= new Anthropic({ timeout: 90_000, maxRetries: 2 }))

export type AiCall = {
  feature: AiFeature
  user: StaffUser
  system: string
  content: Anthropic.Beta.BetaContentBlockParam[]
  /** JSON Schema for the answer (structured outputs: the reply always matches it). */
  schema: Record<string, unknown>
  maxTokens?: number
}

/** Run one structured request with budget, limits and refusal handling. Returns the parsed JSON and the usage row id. */
export async function runAi<T>(call: AiCall): Promise<{ data: T; usageId: number; model: string; costUsd: number }> {
  const cfg = await aiConfig()
  const problem = accessProblem(cfg, call.user, call.feature)
  if (problem) throw new AiError(problem, 403, 'not_allowed')
  await releaseStaleReservations()

  const maxTokens = call.maxTokens ?? 4000
  const inputChars = call.system.length + JSON.stringify(call.content).length
  // Images are ~1.6k tokens each at most for our sizes; text ≈ 1 token per 3 characters (conservative).
  const imageTokens = call.content.filter((c) => c.type === 'image').length * 1600
  // Thinking tokens are billed as output; the max_tokens cap bounds them together with the answer.
  const estimate = costUsd(cfg.model, Math.ceil(inputChars / 3) + imageTokens, maxTokens)
  const usageId = await reserve(cfg, call.user, call.feature, estimate)

  try {
    const res = await anthropic().beta.messages.create({
      model: cfg.model,
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: cfg.effort, format: { type: 'json_schema', schema: call.schema } },
      system: call.system,
      messages: [{ role: 'user', content: call.content }],
    })
    await settle(usageId, res.model, res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0), res.usage.output_tokens)
    if (res.stop_reason === 'refusal') throw new AiError('The AI declined this request. Nothing was changed.', 422, 'refusal')
    if (res.stop_reason === 'max_tokens') throw new AiError('The AI answer was cut off. Try again with less content.', 502, 'truncated')
    const text = res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text
    if (!text) throw new AiError('The AI returned no answer.', 502, 'empty')
    return { data: JSON.parse(text) as T, usageId, model: res.model, costUsd: costUsd(res.model, res.usage.input_tokens, res.usage.output_tokens) }
  } catch (e) {
    const settled = await q<{ status: string }>(`SELECT status FROM ich_ai_usage WHERE id = $1`, [usageId])
    if (settled.rows[0]?.status === 'reserved') await refund(usageId, (e as Error).message)
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.RateLimitError) throw new AiError('Anthropic is rate-limiting requests right now. Try again shortly.', 429, 'provider_rate_limited')
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('The Anthropic API key was rejected. The Owner should check ANTHROPIC_API_KEY.', 502, 'provider_auth')
    if (e instanceof Anthropic.BadRequestError) throw new AiError(`Anthropic rejected the request: ${e.message.slice(0, 200)}`, 502, 'provider_bad_request')
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('Could not reach Anthropic. Check the server’s internet connection.', 502, 'provider_unreachable')
    if (e instanceof Anthropic.APIError) throw new AiError(`Anthropic error ${e.status ?? ''}`.trim(), 502, 'provider_error')
    throw new AiError('The AI request failed.', 500)
  }
}
