/** Date display settings from General settings (all optional; defaults match the original site). */
export type DateOpts = { dateFormat?: string | null; timezone?: string | null }

export const DATE_FORMATS = [
  { value: 'long-in', example: '9 December 2026' },
  { value: 'long', example: 'December 9, 2026' },
  { value: 'iso', example: '2026-12-09' },
  { value: 'us', example: '12/09/2026' },
  { value: 'eu', example: '09/12/2026' },
  { value: 'dot', example: '09.12.2026' },
] as const

export const TIME_FORMATS = [
  { value: '12', example: '5:33 am' },
  { value: '12u', example: '5:33 AM' },
  { value: '24', example: '17:33' },
] as const

export function formatDate(iso?: string | null, o: DateOpts = {}) {
  if (!iso) return ''
  const timeZone = o.timezone || 'Asia/Kolkata'
  const date = new Date(iso)
  if (o.dateFormat === 'long') return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(date)
  if (!o.dateFormat || o.dateFormat === 'long-in') {
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(date)
  }
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(date).map((x) => [x.type, x.value]),
  )
  switch (o.dateFormat) {
    case 'iso':
      return `${p.year}-${p.month}-${p.day}`
    case 'us':
      return `${p.month}/${p.day}/${p.year}`
    case 'eu':
      return `${p.day}/${p.month}/${p.year}`
    case 'dot':
      return `${p.day}.${p.month}.${p.year}`
    default:
      return `${p.day}/${p.month}/${p.year}`
  }
}
