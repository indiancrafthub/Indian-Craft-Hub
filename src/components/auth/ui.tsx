'use client'

import { useState } from 'react'

export function Card({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
      <h1 className="font-serif text-2xl text-stone-900">{title}</h1>
      {subtitle ? <div className="mt-2 text-sm text-stone-600">{subtitle}</div> : null}
      <div className="mt-6">{children}</div>
    </div>
  )
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string
  hint?: React.ReactNode
  children: React.ReactNode
  htmlFor: string
}) {
  return (
    <div className="mb-4">
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-stone-800">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs text-stone-500">{hint}</p> : null}
    </div>
  )
}

export const inputClass =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 shadow-sm outline-none focus:border-orange-700 focus:ring-2 focus:ring-orange-200 disabled:bg-stone-100'

export function Button({
  children,
  pending,
  variant = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean; variant?: 'primary' | 'secondary' | 'danger' }) {
  const styles = {
    primary: 'bg-orange-800 text-white hover:bg-orange-900',
    secondary: 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50',
    danger: 'bg-red-700 text-white hover:bg-red-800',
  }[variant]
  return (
    <button
      {...props}
      disabled={pending || props.disabled}
      className={`inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold shadow-sm disabled:opacity-60 ${styles} ${props.className ?? ''}`}
    >
      {pending ? 'Please wait…' : children}
    </button>
  )
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'success'; children: React.ReactNode }) {
  if (!children) return null
  const styles = {
    error: 'border-red-200 bg-red-50 text-red-800',
    info: 'border-sky-200 bg-sky-50 text-sky-900',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  }[kind]
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`mb-4 rounded-lg border px-3 py-2 text-sm ${styles}`}>
      {children}
    </div>
  )
}

/** Password input that allows paste and password managers, with a show/hide toggle. */
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  minLength,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'new-password' | 'current-password'
  minLength?: number
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="flex gap-2">
      <input
        id={id}
        name={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={128}
        required
        spellCheck={false}
        className={inputClass}
      />
      <button type="button" onClick={() => setShow((s) => !s)} className="shrink-0 rounded-lg border border-stone-300 px-3 text-xs text-stone-700 hover:bg-stone-50">
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  )
}

/** One-time-code input: numeric keypad, OS autofill, paste of "123 456" or "123-456" works. */
export function CodeInput({ id, value, onChange, label = '6-digit code' }: { id: string; value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <Field label={label} htmlFor={id}>
      <input
        id={id}
        name={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 \-]{6,8}"
        maxLength={8}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        className={`${inputClass} text-center font-mono text-2xl tracking-[0.4em]`}
      />
    </Field>
  )
}
