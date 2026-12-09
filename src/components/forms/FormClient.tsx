'use client'

import Script from 'next/script'
import { type FormEvent, useId, useMemo, useRef, useState } from 'react'

import { track } from '@/analytics/track'
import { FILE_ACCEPT, type FieldValue, type PublicField, type PublicForm, type Values, visibleKeys } from '@/forms/types'

type Props = {
  form: PublicForm
  renderToken: string
  sourcePath: string
  pageTitle: string
  preview?: boolean
}

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`

function initialValues(fields: PublicField[]): Values {
  const v: Values = {}
  for (const f of fields) {
    if (['heading', 'submit', 'file', 'hidden'].includes(f.type)) continue
    const d = f.defaultValue ?? ''
    v[f.key] = f.type === 'multiselect' || f.type === 'checkboxes' ? d.split(',').map((s) => s.trim()).filter(Boolean) : f.type === 'consent' ? (d ? 'yes' : '') : d
  }
  return v
}

const inputClass =
  'block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base text-stone-900 shadow-sm placeholder:text-stone-400 focus:border-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-700/30 aria-[invalid=true]:border-red-600'

/** Public form renderer. The server repeats every rule shown here. */
export function FormClient({ form, renderToken, sourcePath, pageTitle, preview }: Props) {
  const [values, setValues] = useState<Values>(() => initialValues(form.fields))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')
  const [idem, setIdem] = useState(newKey)
  const formRef = useRef<HTMLFormElement>(null)
  const doneRef = useRef<HTMLDivElement>(null)
  const visible = useMemo(() => visibleKeys(form.fields, values), [form.fields, values])
  // Unique per embed, so the same form can appear several times on one page.
  const uid = `f${form.id}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const hasSubmit = form.fields.some((f) => f.type === 'submit')

  const set = (key: string, value: FieldValue) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key)))
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === 'submitting' || preview) return
    const el = formRef.current!
    // Quick check for required answers; the server validates everything again.
    const missing: Record<string, string> = {}
    for (const f of form.fields) {
      if (!f.required || !visible.has(f.key) || ['heading', 'submit', 'hidden'].includes(f.type)) continue
      if (f.type === 'file') {
        const input = el.querySelector<HTMLInputElement>(`input[name="${f.key}"]`)
        if (!input?.files?.length) missing[f.key] = form.messages.required
        continue
      }
      const v = values[f.key]
      if (Array.isArray(v) ? !v.length : !String(v ?? '').trim()) missing[f.key] = form.messages.required
    }
    if (Object.keys(missing).length) return fail(missing, form.messages.error)

    setStatus('submitting')
    setMessage('')
    const data = new FormData(el)
    data.set('_form', String(form.id))
    data.set('_t', renderToken)
    data.set('_idem', idem)
    data.set('_source', sourcePath)
    data.set('_title', pageTitle)
    data.set('_query', window.location.search.slice(1))
    try {
      const res = await fetch('/form-api/submit', { method: 'POST', body: data, credentials: 'same-origin' })
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; errors?: Record<string, string>; redirect?: string | null; ref?: string; duplicate?: boolean }
      if (res.ok && body.ok) {
        // Conversion only after the server accepted the entry (spam gets no ref). Newsletter sign-ups
        // count when the subscription is confirmed instead. Keyed by the reference: sent once.
        if (body.ref && form.formType !== 'newsletter') track('generate_lead', { form_id: form.uid, form_name: form.name, transaction_id: body.ref }, { dedupeKey: `lead:${body.ref}` })
        if (body.redirect) {
          const to = body.redirect
          setTimeout(() => window.location.assign(to), 200)
          return
        }
        setStatus('success')
        setMessage(body.message || form.messages.success)
        setIdem(newKey())
        requestAnimationFrame(() => doneRef.current?.focus())
        return
      }
      fail(body.errors ?? {}, body.message || form.messages.error)
    } catch {
      fail({}, 'We could not reach the server. Check your connection and try again; your answers are still here.')
    }
  }

  function fail(errs: Record<string, string>, msg: string) {
    setErrors(errs)
    setStatus('error')
    setMessage(msg)
    const first = form.fields.find((f) => errs[f.key])
    if (first) requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[data-field="${first.key}"] input, [data-field="${first.key}"] select, [data-field="${first.key}"] textarea`)?.focus())
  }

  if (status === 'success') {
    return (
      <div ref={doneRef} tabIndex={-1} role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900 outline-none">
        <p className="whitespace-pre-line text-base font-medium">{message}</p>
      </div>
    )
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate aria-describedby={`${uid}-status`} className="not-prose" data-form-id={form.uid} data-form-name={form.name} data-preview={preview ? 'true' : undefined}>
      {preview ? (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Preview ({form.status}, version {form.version}). Only signed-in staff see this page; submissions are turned off.
        </p>
      ) : null}
      {form.captchaSiteKey ? <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer /> : null}

      <div id={`${uid}-status`} role="alert" aria-live="assertive" className={status === 'error' && message ? 'mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800' : 'sr-only'}>
        {status === 'error' ? message : ''}
      </div>

      {/* Honeypot: invisible to people, tempting to bots. */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
        <label>
          Leave this empty
          <input type="text" name="_hp" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
        {form.fields.map((f) =>
          visible.has(f.key) && f.type !== 'hidden' ? (
            <div key={f.key} data-field={f.key} className={f.width === 'half' && f.type !== 'heading' ? 'sm:col-span-1' : 'sm:col-span-2'}>
              <FieldView f={f} uid={uid} value={values[f.key]} error={errors[f.key]} onChange={(v) => set(f.key, v)} disabled={status === 'submitting'} busy={status === 'submitting'} preview={preview} />
            </div>
          ) : null,
        )}
        {form.captchaSiteKey ? (
          <div className="sm:col-span-2">
            <div className="cf-turnstile" data-sitekey={form.captchaSiteKey} />
          </div>
        ) : null}
        {!hasSubmit ? (
          <div className="sm:col-span-2">
            <SubmitButton label="Submit" busy={status === 'submitting'} preview={preview} />
          </div>
        ) : null}
      </div>
    </form>
  )
}

function SubmitButton({ label, busy, preview }: { label: string; busy: boolean; preview?: boolean }) {
  return (
    <button
      type="submit"
      disabled={busy || preview}
      aria-disabled={busy || preview}
      className="inline-flex min-h-11 items-center justify-center rounded-lg bg-orange-800 px-6 py-2.5 font-semibold text-white shadow-sm transition hover:bg-orange-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? 'Sending…' : label}
    </button>
  )
}

type FieldProps = {
  f: PublicField
  uid: string
  value: FieldValue | undefined
  error?: string
  onChange: (v: FieldValue) => void
  disabled: boolean
  busy: boolean
  preview?: boolean
}

function FieldView({ f, uid, value, error, onChange, disabled, busy, preview }: FieldProps) {
  const id = `${uid}-${f.key}`
  const help = f.helpText ? `${id}-help` : undefined
  const err = error ? `${id}-error` : undefined
  const describedBy = [help, err].filter(Boolean).join(' ') || undefined
  const common = { id, name: f.key, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy, 'aria-required': f.required || undefined, disabled }

  if (f.type === 'heading') {
    return (
      <div className="pt-2">
        <h3 className="font-serif text-xl text-stone-900">{f.label}</h3>
        {f.helpText ? <p className="mt-1 text-sm text-stone-600">{f.helpText}</p> : null}
      </div>
    )
  }
  if (f.type === 'submit') return <SubmitButton label={f.label || 'Submit'} busy={busy} preview={preview} />

  const label = (
    <>
      {f.label}
      {f.required ? (
        <>
          <span aria-hidden="true" className="ml-0.5 text-red-700">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </>
      ) : null}
    </>
  )
  const helpEl = f.helpText ? (
    <p id={help} className="mt-1 text-sm text-stone-500">
      {f.helpText}
    </p>
  ) : null
  const errEl = error ? (
    <p id={err} className="mt-1 text-sm font-medium text-red-700">
      {error}
    </p>
  ) : null
  const str = typeof value === 'string' ? value : ''
  const arr = Array.isArray(value) ? value : []

  if (f.type === 'radio' || f.type === 'checkboxes') {
    const multi = f.type === 'checkboxes'
    return (
      <fieldset aria-describedby={describedBy} aria-required={f.required || undefined}>
        <legend className="mb-1.5 text-sm font-medium text-stone-800">{label}</legend>
        <div className="space-y-2">
          {f.choices.map((c, i) => (
            <label key={c.value} className="flex cursor-pointer items-start gap-2.5 text-stone-800">
              <input
                type={multi ? 'checkbox' : 'radio'}
                id={i === 0 ? id : undefined}
                name={f.key}
                value={c.value}
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                checked={multi ? arr.includes(c.value) : str === c.value}
                onChange={(e) => (multi ? onChange(e.target.checked ? [...arr, c.value] : arr.filter((x) => x !== c.value)) : onChange(c.value))}
                className="mt-1 size-4 accent-orange-800"
              />
              <span>{c.label}</span>
            </label>
          ))}
        </div>
        {helpEl}
        {errEl}
      </fieldset>
    )
  }

  if (f.type === 'consent') {
    return (
      <div>
        <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5 text-stone-800">
          <input {...common} type="checkbox" value="yes" checked={str === 'yes'} onChange={(e) => onChange(e.target.checked ? 'yes' : '')} className="mt-1 size-4 shrink-0 accent-orange-800" />
          <span>
            {f.consentText || f.label}
            {f.required ? (
              <>
                <span aria-hidden="true" className="ml-0.5 text-red-700">
                  *
                </span>
                <span className="sr-only"> (required)</span>
              </>
            ) : null}
          </span>
        </label>
        {helpEl}
        {errEl}
      </div>
    )
  }

  const labelEl = (
    <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-stone-800">
      {label}
    </label>
  )

  if (f.type === 'textarea') {
    return (
      <div>
        {labelEl}
        <textarea {...common} rows={6} value={str} placeholder={f.placeholder ?? undefined} maxLength={f.maxLength ?? 5000} onChange={(e) => onChange(e.target.value)} className={inputClass} />
        {helpEl}
        {errEl}
      </div>
    )
  }

  if (f.type === 'select' || f.type === 'multiselect') {
    const multi = f.type === 'multiselect'
    return (
      <div>
        {labelEl}
        <select
          {...common}
          multiple={multi}
          value={multi ? arr : str}
          onChange={(e) => onChange(multi ? Array.from(e.target.selectedOptions).map((o) => o.value) : e.target.value)}
          className={`${inputClass} ${multi ? 'min-h-32' : ''}`}
        >
          {!multi ? <option value="">{f.placeholder || 'Choose…'}</option> : null}
          {f.choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {helpEl}
        {errEl}
      </div>
    )
  }

  if (f.type === 'file') {
    const kinds = f.fileKinds ?? []
    const max = f.maxFiles ?? 1
    return (
      <div>
        {labelEl}
        <input
          {...common}
          type="file"
          multiple={max > 1}
          accept={kinds.map((k) => FILE_ACCEPT[k]).join(',')}
          className="block w-full text-sm text-stone-700 file:mr-3 file:rounded-md file:border-0 file:bg-stone-200 file:px-3 file:py-2 file:font-medium file:text-stone-800 hover:file:bg-stone-300"
        />
        <p className="mt-1 text-xs text-stone-500">
          {kinds.map((k) => k.toUpperCase()).join(', ')} · up to {f.maxFileMb ?? 5} MB{max > 1 ? ` each, ${max} files max` : ''}
        </p>
        {helpEl}
        {errEl}
      </div>
    )
  }

  const type = f.type === 'number' ? 'text' : f.type
  const extra =
    f.type === 'email'
      ? { autoComplete: 'email', inputMode: 'email' as const }
      : f.type === 'tel'
        ? { autoComplete: 'tel', inputMode: 'tel' as const }
        : f.type === 'number'
          ? { inputMode: 'decimal' as const }
          : f.type === 'url'
            ? { inputMode: 'url' as const }
            : f.type === 'date'
              ? { min: f.min ?? undefined, max: f.max ?? undefined }
              : /name/.test(f.key)
                ? { autoComplete: f.key.includes('first') ? 'given-name' : 'name' }
                : {}
  return (
    <div>
      {labelEl}
      <input {...common} {...extra} type={type} value={str} placeholder={f.placeholder ?? undefined} maxLength={f.maxLength ?? undefined} onChange={(e) => onChange(e.target.value)} className={inputClass} />
      {helpEl}
      {errEl}
    </div>
  )
}
