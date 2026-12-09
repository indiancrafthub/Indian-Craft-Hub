/**
 * Fact guard for AI output (pure, unit-tested). The assistant must never invent prices, ratings,
 * review counts, discounts or other figures: any number in a suggestion has to appear in the source
 * text it was given. Also blocks contact details and markup.
 */
const NUMBER = /(?:₹|rs\.?\s*|inr\s*|\$|usd\s*|€|£)?\d[\d,]*(?:\.\d+)?\s*(?:%|\+|k\b|lakh|crore|stars?|★)?/gi
const RATING_WORDS = /\b(\d(?:\.\d)?\s*(?:\/|out of)\s*(?:5|10)|[★☆]{2,}|rated\s+\d|\d+\s+reviews?)\b/i
const CONTACT = /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+?\d[\s-]?){10,13}/
const MARKUP = /<\/?[a-z][^>]*>|\{\{|\}\}|```/i

const digits = (s: string) => s.replace(/[^\d.]/g, '').replace(/^\.+|\.+$/g, '')

export type GuardIssue = { kind: 'number' | 'rating' | 'contact' | 'markup' | 'length'; detail: string }

/** Problems in `text` given the `source` it must stay faithful to. Empty array = safe. */
export function checkFacts(text: string, source: string, opts: { maxLength?: number } = {}): GuardIssue[] {
  const issues: GuardIssue[] = []
  const known = new Set((source.match(NUMBER) ?? []).map(digits).filter(Boolean))
  for (const m of text.match(NUMBER) ?? []) {
    const d = digits(m)
    if (d && !known.has(d)) issues.push({ kind: 'number', detail: m.trim() })
  }
  const rating = text.match(RATING_WORDS)
  if (rating && !source.includes(rating[0])) issues.push({ kind: 'rating', detail: rating[0] })
  const contact = text.match(CONTACT)
  if (contact && !source.includes(contact[0])) issues.push({ kind: 'contact', detail: contact[0] })
  if (MARKUP.test(text)) issues.push({ kind: 'markup', detail: 'HTML, template or code markup' })
  if (opts.maxLength && text.length > opts.maxLength) issues.push({ kind: 'length', detail: `${text.length} > ${opts.maxLength} characters` })
  return issues
}

/** Collect human-readable text from rich text (Lexical), Puck layouts or any JSON, capped. */
export function collectText(value: unknown, max = 12_000): string {
  const out: string[] = []
  let size = 0
  const SKIP = /^(id|type|url|href|src|key|version|format|direction|indent|mode|style|className|icon|tone|size|width|height|blockType|_status)$/i
  const walk = (v: unknown, key = '') => {
    if (size >= max || v == null) return
    if (typeof v === 'string') {
      if (SKIP.test(key) || v.length < 2 || /^[\w-]{20,}$/.test(v) || /^https?:/.test(v)) return
      const t = v.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      if (t) {
        out.push(t)
        size += t.length + 1
      }
      return
    }
    if (Array.isArray(v)) return v.forEach((x) => walk(x, key))
    if (typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, k)
  }
  walk(value)
  return out.join('\n').slice(0, max)
}
