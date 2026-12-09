import { isPossiblePhoneNumber } from 'libphonenumber-js'

import { sniff } from './files'
import { FILE_LIMITS, type FieldValue, type FileKind, LAYOUT_TYPES, MULTI_TYPES, type PublicField, type PublicForm, type Values, visibleKeys } from './types'

export type StoredEntry = {
  key: string
  label: string
  type: string
  value: FieldValue
  /** Human-readable value (choice labels, "Yes" for consent). */
  display: string
  sensitive?: boolean
  consentText?: string
}

export type PendingFile = { key: string; name: string; size: number; kind: FileKind; buf: Buffer }

export type Context = {
  sourcePath: string
  pageTitle: string
  query: Record<string, string>
  /** Values of hidden "static" fields, taken from the saved form (never from the browser). */
  staticValues: Record<string, string>
}

export type Validated = {
  errors: Record<string, string>
  values: Values
  entries: StoredEntry[]
  files: PendingFile[]
}

const EMAIL = /^[^\s@<>"(),;:]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const DEFAULT_MAX: Record<string, number> = { text: 500, textarea: 5000, email: 254, tel: 40, url: 500, number: 40, date: 10 }

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '')

function rawValue(form: FormData, f: PublicField, ctx: Context): FieldValue {
  if (f.type === 'hidden') {
    switch (f.hiddenSource) {
      case 'static':
        return ctx.staticValues[f.key] ?? ''
      case 'page_title':
        return ctx.pageTitle.slice(0, 200)
      case 'query_param':
        return String(ctx.query[f.paramName || ''] ?? '').slice(0, 200)
      default:
        return ctx.sourcePath
    }
  }
  if (MULTI_TYPES.includes(f.type)) return form.getAll(f.key).map((v) => str(v).trim()).filter(Boolean)
  if (f.type === 'consent') return form.get(f.key) ? 'yes' : ''
  return str(form.get(f.key)).replace(/\r\n/g, '\n').trim()
}

/** Validate a submission against the published definition. Never trusts the browser's visibility. */
export async function validateSubmission(def: PublicForm, form: FormData, ctx: Context): Promise<Validated> {
  const errors: Record<string, string> = {}
  const values: Values = {}
  for (const f of def.fields) if (f.type !== 'file' && !LAYOUT_TYPES.includes(f.type)) values[f.key] = rawValue(form, f, ctx)
  const visible = visibleKeys(def.fields, values)

  const entries: StoredEntry[] = []
  const files: PendingFile[] = []
  let totalBytes = 0
  const required = def.messages.required

  for (const f of def.fields) {
    if (LAYOUT_TYPES.includes(f.type) || !visible.has(f.key)) {
      delete values[f.key]
      continue
    }

    if (f.type === 'file') {
      const list = form.getAll(f.key).filter((v): v is File => typeof v === 'object' && v !== null && 'arrayBuffer' in v && v.size > 0)
      const maxFiles = Math.min(f.maxFiles || 1, FILE_LIMITS.maxFilesPerField)
      const maxBytes = Math.min(f.maxFileMb || 5, FILE_LIMITS.maxFileMb) * 1024 * 1024
      const kinds = f.fileKinds ?? []
      if (!list.length) {
        if (f.required) errors[f.key] = required
        entries.push({ key: f.key, label: f.label, type: f.type, value: [], display: '' })
        continue
      }
      if (list.length > maxFiles) {
        errors[f.key] = `Attach at most ${maxFiles} file${maxFiles > 1 ? 's' : ''}.`
        continue
      }
      const accepted: PendingFile[] = []
      for (const file of list) {
        if (file.size > maxBytes) {
          errors[f.key] = `"${file.name.slice(0, 60)}" is larger than ${Math.round(maxBytes / 1048576)} MB.`
          break
        }
        const buf = Buffer.from(await file.arrayBuffer())
        const kind = sniff(buf, file.name)
        if (!kind || !kinds.includes(kind)) {
          errors[f.key] = `"${file.name.slice(0, 60)}" is not an allowed file type (${kinds.join(', ').toUpperCase()}).`
          break
        }
        totalBytes += buf.length
        accepted.push({ key: f.key, name: file.name, size: buf.length, kind, buf })
      }
      if (totalBytes > FILE_LIMITS.maxTotalMb * 1024 * 1024) errors[f.key] = `Attachments may total ${FILE_LIMITS.maxTotalMb} MB at most.`
      if (errors[f.key]) continue
      files.push(...accepted)
      entries.push({
        key: f.key,
        label: f.label,
        type: f.type,
        value: accepted.map((a) => a.name),
        display: accepted.map((a) => a.name).join(', '),
        sensitive: true,
      })
      continue
    }

    const v = values[f.key]
    const empty = Array.isArray(v) ? v.length === 0 : !v
    if (empty) {
      if (f.required && f.type !== 'hidden') errors[f.key] = required
      entries.push({ key: f.key, label: f.label, type: f.type, value: Array.isArray(v) ? [] : '', display: '', sensitive: f.sensitive })
      continue
    }

    const err = checkValue(f, v)
    if (err) {
      errors[f.key] = err
      continue
    }
    entries.push({
      key: f.key,
      label: f.label,
      type: f.type,
      value: v,
      display: displayOf(f, v),
      sensitive: f.sensitive,
      ...(f.type === 'consent' ? { consentText: f.consentText || f.label } : {}),
    })
  }
  return { errors, values, entries, files }
}

function checkValue(f: PublicField, v: FieldValue): string | null {
  const choices = new Set(f.choices.map((c) => c.value))
  if (Array.isArray(v)) {
    if (!MULTI_TYPES.includes(f.type)) return 'Invalid value.'
    if (v.length > 50 || v.some((x) => !choices.has(x))) return 'Choose from the options shown.'
    return null
  }
  const max = f.maxLength || DEFAULT_MAX[f.type] || 500
  if (v.length > max) return `Use at most ${max} characters.`
  if (f.minLength && v.length < f.minLength) return `Use at least ${f.minLength} characters.`
  switch (f.type) {
    case 'email':
      return EMAIL.test(v) && v.length <= 254 ? null : 'Enter a valid email address.'
    case 'tel':
      return /^[+()\d\s.-]{5,25}$/.test(v) && isPossiblePhoneNumber(v, 'IN') ? null : 'Enter a valid phone number.'
    case 'url':
      try {
        const u = new URL(v)
        return ['http:', 'https:'].includes(u.protocol) ? null : 'Enter a link starting with https://'
      } catch {
        return 'Enter a full link, e.g. https://example.com'
      }
    case 'number': {
      if (!/^-?\d+(\.\d+)?$/.test(v)) return 'Enter a number.'
      const n = Number(v)
      if (f.min && n < Number(f.min)) return `The minimum is ${f.min}.`
      if (f.max && n > Number(f.max)) return `The maximum is ${f.max}.`
      return null
    }
    case 'date': {
      if (!DATE.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) return 'Enter a valid date.'
      if (f.min && DATE.test(f.min) && v < f.min) return `Choose ${f.min} or later.`
      if (f.max && DATE.test(f.max) && v > f.max) return `Choose ${f.max} or earlier.`
      return null
    }
    case 'select':
    case 'radio':
      return choices.has(v) ? null : 'Choose from the options shown.'
    case 'consent':
      return v === 'yes' ? null : 'Invalid value.'
    default:
      return null
  }
}

function displayOf(f: PublicField, v: FieldValue): string {
  const label = (x: string) => f.choices.find((c) => c.value === x)?.label ?? x
  if (Array.isArray(v)) return v.map(label).join(', ')
  if (f.type === 'consent') return 'Yes'
  if (f.type === 'select' || f.type === 'radio') return label(v)
  return v
}
