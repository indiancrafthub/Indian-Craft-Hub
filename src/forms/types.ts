/**
 * Shared types for the Forms module. Nothing here imports server code, so the public form renderer
 * (a client component) can use the same definitions and visibility rules as the server.
 */

export const FIELD_TYPES = [
  { label: 'Short text', value: 'text' },
  { label: 'Email', value: 'email' },
  { label: 'Phone', value: 'tel' },
  { label: 'Website (URL)', value: 'url' },
  { label: 'Number', value: 'number' },
  { label: 'Date', value: 'date' },
  { label: 'Paragraph (textarea)', value: 'textarea' },
  { label: 'Dropdown', value: 'select' },
  { label: 'Multi-select', value: 'multiselect' },
  { label: 'Radio buttons', value: 'radio' },
  { label: 'Checkboxes', value: 'checkboxes' },
  { label: 'Consent checkbox', value: 'consent' },
  { label: 'File attachment', value: 'file' },
  { label: 'Hidden context field', value: 'hidden' },
  { label: 'Section heading', value: 'heading' },
  { label: 'Submit button', value: 'submit' },
] as const
export type FieldType = (typeof FIELD_TYPES)[number]['value']

export const CHOICE_TYPES: FieldType[] = ['select', 'multiselect', 'radio', 'checkboxes']
export const MULTI_TYPES: FieldType[] = ['multiselect', 'checkboxes']
/** Types that never carry a visitor value. */
export const LAYOUT_TYPES: FieldType[] = ['heading', 'submit']

export const FILE_KINDS = [
  { label: 'PDF', value: 'pdf' },
  { label: 'JPEG image', value: 'jpg' },
  { label: 'PNG image', value: 'png' },
  { label: 'WebP image', value: 'webp' },
  { label: 'Word (.docx)', value: 'docx' },
  { label: 'Plain text (.txt)', value: 'txt' },
] as const
export type FileKind = (typeof FILE_KINDS)[number]['value']
export const FILE_ACCEPT: Record<FileKind, string> = {
  pdf: '.pdf,application/pdf',
  jpg: '.jpg,.jpeg,image/jpeg',
  png: '.png,image/png',
  webp: '.webp,image/webp',
  docx: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: '.txt,text/plain',
}
/** Hard server limits, whatever a form says. */
export const FILE_LIMITS = { maxFileMb: 10, maxTotalMb: 20, maxFilesPerField: 5 }

export type Operator = 'equals' | 'not_equals' | 'contains' | 'filled' | 'empty'
export type Rule = { field: string; operator: Operator; value?: string | null }

export type PublicField = {
  key: string
  type: FieldType
  label: string
  helpText?: string | null
  placeholder?: string | null
  required: boolean
  defaultValue?: string | null
  width: 'full' | 'half'
  choices: { label: string; value: string }[]
  minLength?: number | null
  maxLength?: number | null
  min?: string | null
  max?: string | null
  consentText?: string | null
  fileKinds?: FileKind[]
  maxFileMb?: number | null
  maxFiles?: number | null
  hiddenSource?: 'static' | 'page_url' | 'page_title' | 'query_param' | null
  paramName?: string | null
  sensitive?: boolean
  showWhen?: { logic: 'all' | 'any'; rules: Rule[] } | null
}

/** What the browser may see: no recipients, routing or email templates. */
export type PublicForm = {
  id: number
  uid: string
  name: string
  slug: string
  status: 'draft' | 'published' | 'paused' | 'archived'
  version: number
  formType: 'contact' | 'enquiry' | 'newsletter' | 'custom'
  fields: PublicField[]
  messages: {
    success: string
    error: string
    unavailable: string
    required: string
  }
  afterSubmit: { mode: 'message' | 'redirect'; redirectPath?: string | null }
  captchaSiteKey?: string | null
}

export type FieldValue = string | string[]
export type Values = Record<string, FieldValue>

const isEmpty = (v: FieldValue | undefined) => (Array.isArray(v) ? v.length === 0 : !String(v ?? '').trim())

function ruleMatches(rule: Rule, value: FieldValue | undefined): boolean {
  const target = String(rule.value ?? '').trim().toLowerCase()
  const list = (Array.isArray(value) ? value : [String(value ?? '')]).map((v) => v.trim().toLowerCase())
  switch (rule.operator) {
    case 'filled':
      return !isEmpty(value)
    case 'empty':
      return isEmpty(value)
    case 'equals':
      return list.includes(target)
    case 'not_equals':
      return !list.includes(target)
    case 'contains':
      return list.some((v) => v.includes(target))
    default:
      return true
  }
}

/**
 * Which fields are visible for these values. Evaluated in form order, so a rule that points at a
 * hidden field sees it as empty. Used by the browser and, identically, by the server.
 */
export function visibleKeys(fields: PublicField[], values: Values): Set<string> {
  const visible = new Set<string>()
  for (const f of fields) {
    const rules = f.showWhen?.rules ?? []
    if (!rules.length) {
      visible.add(f.key)
      continue
    }
    const results = rules.map((r) => ruleMatches(r, visible.has(r.field) ? values[r.field] : undefined))
    const ok = f.showWhen?.logic === 'any' ? results.some(Boolean) : results.every(Boolean)
    if (ok) visible.add(f.key)
  }
  return visible
}

export const MERGE_SYSTEM_TAGS = ['form_name', 'submission_ref', 'submission_date', 'page_url', 'all_fields', 'site_name'] as const

/** `{{ tag }}` names used in a template. */
export function tagsIn(template: string | null | undefined): string[] {
  const out = new Set<string>()
  for (const m of String(template ?? '').matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) out.add(m[1])
  return [...out]
}

/** A field key: lower snake_case, starts with a letter, 40 characters at most. */
export function toKey(label: string): string {
  const k = label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  return /^[a-z]/.test(k) ? k : `field_${k}`.replace(/_+$/, '')
}

/** Internal path only: "/thank-you", never "//evil.example" or "https://…". */
export const isInternalPath = (p: unknown): p is string =>
  typeof p === 'string' && /^\/(?!\/)[A-Za-z0-9\-._~/%?=&#]*$/.test(p) && !p.includes('\\') && p.length <= 300
