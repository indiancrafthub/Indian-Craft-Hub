/**
 * Merge tags for form emails. Templates are plain text written by staff; every visitor value is
 * escaped for HTML and stripped of line breaks in subjects. The HTML part is generated from the
 * text, so no staff- or visitor-supplied markup ever reaches an email.
 */

export type MergeValue = { text: string; /** Trusted HTML (system links only). */ html?: string }
export type MergeMap = Record<string, MergeValue>

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

const TAG = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g

/** Replace tags in a one-line template (subjects). Unknown tags become empty. */
export function renderLine(template: string, map: MergeMap): string {
  return String(template || '')
    .replace(TAG, (_, name: string) => map[name]?.text ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 200)
}

/** Plain text and HTML versions of a body template. */
export function renderBody(template: string, map: MergeMap): { text: string; html: string } {
  let text = ''
  let html = ''
  let last = 0
  const src = String(template || '').replace(/\r\n/g, '\n')
  for (const m of src.matchAll(TAG)) {
    const literal = src.slice(last, m.index)
    text += literal
    html += escapeHtml(literal)
    const v = map[m[1]]
    text += v?.text ?? ''
    html += v ? (v.html ?? escapeHtml(v.text)) : ''
    last = (m.index ?? 0) + m[0].length
  }
  text += src.slice(last)
  html += escapeHtml(src.slice(last))
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), html: wrapHtml(html) }
}

function wrapHtml(inner: string): string {
  const paragraphs = inner
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .split('\n\n')
    .map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`)
    .join('')
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.55;color:#292524;max-width:640px">${paragraphs}</div>`
}

/** A system link (confirm, unsubscribe): shown as a real link in HTML. */
export const linkValue = (url: string, label?: string): MergeValue => ({
  text: url,
  html: `<a href="${escapeHtml(url)}" style="color:#9a3412">${escapeHtml(label ?? url)}</a>`,
})
