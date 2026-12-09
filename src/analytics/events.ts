/**
 * The one documented event map for the public site. Every event, its trigger, the only parameters
 * it may carry, and the consent it needs. Anything not listed here is dropped before it leaves the
 * browser. Shared by the tracker, the local inspector, the owner guide and the tests.
 */
export type EventName = 'page_view' | 'click_outbound' | 'cta_click' | 'form_start' | 'generate_lead' | 'sign_up'

export type EventSpec = {
  trigger: string
  params: readonly string[]
  /** GA4 name / Meta standard event (null = not sent to Meta). */
  meta: string | null
  conversion: boolean
  dedupe: string
}

export const EVENT_MAP: Record<EventName, EventSpec> = {
  page_view: {
    trigger: 'Exactly once per initial page load and once per genuine route change (new path or page number). “Load more” posts, hash links and query-only changes do not count. GA4 automatic page views are switched off (send_page_view: false) so nothing is counted twice.',
    params: ['page_location', 'page_path', 'page_title', 'page_referrer'],
    meta: 'PageView',
    conversion: false,
    dedupe: 'One per path+page number; guarded against React re-renders.',
  },
  click_outbound: {
    trigger: 'Click on a link to another website (not mailto/tel).',
    params: ['link_domain', 'link_url', 'outbound'],
    meta: null,
    conversion: false,
    dedupe: 'Ignored if the same link is clicked again within 2 seconds.',
  },
  cta_click: {
    trigger: 'Click on a builder Button/CTA block (elements marked data-cta).',
    params: ['cta_label', 'cta_location', 'link_url'],
    meta: null,
    conversion: false,
    dedupe: 'Ignored if the same CTA is clicked again within 2 seconds.',
  },
  form_start: {
    trigger: 'First interaction with a form field on this page view.',
    params: ['form_id', 'form_name'],
    meta: null,
    conversion: false,
    dedupe: 'Once per form per page view.',
  },
  generate_lead: {
    trigger: 'After the server ACCEPTED an enquiry (not on click, not for spam, not for previews).',
    params: ['form_id', 'form_name', 'transaction_id'],
    meta: 'Lead',
    conversion: true,
    dedupe: 'Keyed by the submission reference: double clicks, retries and refreshes send it once.',
  },
  sign_up: {
    trigger: 'When a newsletter subscription is CONFIRMED (double opt-in link), not when the form is sent.',
    params: ['method', 'transaction_id'],
    meta: 'CompleteRegistration',
    conversion: true,
    dedupe: 'Keyed by a hash of the confirmation link: refreshing the page does not repeat it.',
  },
}

/** Query parameters that may stay on page_location. Everything else (tokens, emails, ids) is removed. */
export const SAFE_QUERY = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'page']

const EMAIL = /[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/gi
const PHONE = /\+?\d[\d\s().-]{7,}\d/g
const TOKENISH = /\b[A-Za-z0-9_-]{24,}\b/g

export function redactText(v: string): string {
  return v.replace(EMAIL, '[email]').replace(PHONE, '[number]').replace(TOKENISH, '[redacted]').slice(0, 200)
}

export function safeUrl(raw: string, base?: string): string {
  try {
    const u = new URL(raw, base)
    const keep = new URLSearchParams()
    for (const k of SAFE_QUERY) {
      const v = u.searchParams.get(k)
      if (v) keep.set(k, redactText(v).slice(0, 100))
    }
    const q = keep.toString()
    return `${u.origin}${u.pathname}${q ? `?${q}` : ''}`
  } catch {
    return ''
  }
}

/** Keep only allow-listed params; redact anything that looks personal. */
export function sanitizeEvent(name: string, params: Record<string, unknown>, base?: string): { name: EventName; params: Record<string, string | number | boolean> } | null {
  const spec = EVENT_MAP[name as EventName]
  if (!spec) return null
  const out: Record<string, string | number | boolean> = {}
  for (const k of spec.params) {
    const v = params[k]
    if (v === undefined || v === null || v === '') continue
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v
    else if (k.endsWith('location') || k === 'link_url' || k === 'page_referrer') {
      const s = safeUrl(String(v), base)
      if (s) out[k] = s
    } else out[k] = redactText(String(v))
  }
  return { name: name as EventName, params: out }
}
