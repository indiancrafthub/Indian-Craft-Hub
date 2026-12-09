import { getPayloadClient } from '@/lib/payload'
import type { Form, FormEmailSetting } from '@/payload-types'

import type { PublicField, PublicForm } from './types'

export type FormDoc = Form

/** Server-side read of a form, whatever its status (callers decide what to show). */
export async function loadForm(ref: { id?: number | string; slug?: string }): Promise<FormDoc | null> {
  const payload = await getPayloadClient()
  if (ref.id !== undefined && ref.id !== null && ref.id !== '') {
    const id = Number(ref.id)
    if (!Number.isInteger(id) || id <= 0) return null
    return (await payload.findByID({ collection: 'forms', id, depth: 0, overrideAccess: true, disableErrors: true })) ?? null
  }
  if (ref.slug) {
    const r = await payload.find({ collection: 'forms', where: { slug: { equals: ref.slug } }, limit: 1, depth: 0, overrideAccess: true })
    return r.docs[0] ?? null
  }
  return null
}

export async function loadEmailSettings(): Promise<FormEmailSetting> {
  const payload = await getPayloadClient()
  return payload.findGlobal({ slug: 'form-email-settings', depth: 0, overrideAccess: true })
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** The visitor-safe definition: labels, rules and messages only. */
export function toPublicForm(doc: FormDoc): PublicForm {
  const fields: PublicField[] = (doc.fields ?? []).map((f) => ({
    key: f.key || '',
    type: f.type,
    label: f.label,
    helpText: f.helpText ?? null,
    placeholder: f.placeholder ?? null,
    required: Boolean(f.required),
    defaultValue: f.type === 'hidden' && f.hiddenSource === 'static' ? null : (f.defaultValue ?? null),
    width: f.width === 'half' ? 'half' : 'full',
    choices: (f.choices ?? []).map((c) => ({ label: c.label, value: (c.value || c.label).trim() })),
    minLength: num(f.minLength),
    maxLength: num(f.maxLength),
    min: f.min ?? null,
    max: f.max ?? null,
    consentText: f.consentText ?? null,
    fileKinds: f.fileKinds?.length ? f.fileKinds : f.type === 'file' ? ['pdf', 'jpg', 'png'] : undefined,
    maxFileMb: num(f.maxFileMb),
    maxFiles: num(f.maxFiles),
    hiddenSource: f.hiddenSource ?? null,
    paramName: f.paramName ?? null,
    sensitive: Boolean(f.sensitive),
    showWhen: f.rules?.length
      ? { logic: f.showLogic === 'any' ? 'any' : 'all', rules: f.rules.map((r) => ({ field: r.field, operator: r.operator, value: r.value ?? null })) }
      : null,
  }))
  const captchaSiteKey = doc.captcha && process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY : null
  return {
    id: doc.id,
    uid: doc.uid || String(doc.id),
    name: doc.name,
    slug: doc.slug || '',
    status: doc.status,
    version: doc.version || 1,
    formType: doc.formType || 'custom',
    fields: fields.filter((f) => f.key),
    messages: {
      success: doc.messages?.success || 'Thank you! Your message has been sent.',
      error: doc.messages?.error || 'Please check the highlighted fields and try again.',
      unavailable: doc.messages?.unavailable || 'This form is not accepting responses right now.',
      required: doc.messages?.required || 'This field is required.',
    },
    afterSubmit: { mode: doc.afterSubmit?.mode === 'redirect' ? 'redirect' : 'message', redirectPath: doc.afterSubmit?.redirectPath ?? null },
    captchaSiteKey,
  }
}
