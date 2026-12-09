'use client'

import { Building2, Globe2, KeyRound, Mail, Phone, UserRound } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from './api'
import { Button, ConfirmPasswordField, PasswordField, TextField } from './ui'

const COUNTRY_CODES = [
  ['+91', 'India'],
  ['+1', 'United States / Canada'],
  ['+44', 'United Kingdom'],
  ['+971', 'United Arab Emirates'],
  ['+966', 'Saudi Arabia'],
  ['+65', 'Singapore'],
  ['+61', 'Australia'],
  ['+49', 'Germany'],
  ['+33', 'France'],
  ['+977', 'Nepal'],
  ['+880', 'Bangladesh'],
  ['+94', 'Sri Lanka'],
] as const

type Errors = Partial<Record<'setupKey' | 'businessName' | 'fullName' | 'email' | 'mobile' | 'password' | 'confirm', string>>

/** Super Admin sign-up (needs the setup key) and invitation sign-up. The server decides the role. */
export function RegistrationForm({ kind, token, fixedEmail }: { kind: 'owner' | 'invite'; token?: string; fixedEmail?: string }) {
  const [setupKey, setSetupKey] = useState(token ?? '')
  const [businessName, setBusinessName] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState(fixedEmail ?? '')
  const [countryCode, setCountryCode] = useState('+91')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [pending, setPending] = useState(false)

  const clear = (k: keyof Errors) => setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e))

  function validate(): Errors {
    const e: Errors = {}
    if (kind === 'owner' && setupKey.trim().length < 20) e.setupKey = 'Paste the setup key from “pnpm auth:owner-setup”.'
    if (kind === 'owner' && businessName.trim().length < 2) e.businessName = 'Enter your business name.'
    if (fullName.trim().length < 2) e.fullName = 'Enter your full name.'
    if (kind === 'owner' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = 'Enter a valid email address.'
    if (mobile.replace(/\D/g, '').length < 6) e.mobile = 'Enter your mobile number.'
    if ([...password].length < 15) e.password = 'Use at least 15 characters.'
    if (!e.password && confirm !== password) e.confirm = 'Passwords do not match.'
    return e
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    const first = Object.values(e).find(Boolean)
    if (first) {
      toast.error(first)
      return
    }
    setPending(true)
    try {
      const body: Record<string, unknown> = { token: kind === 'owner' ? setupKey.trim() : token, fullName, countryCode, mobile, password }
      if (kind === 'owner') {
        body.email = email
        body.businessName = businessName
      }
      const res = await api<{ next: string; delivered: boolean; email: string }>(kind === 'owner' ? 'register-owner' : 'register-invite', body)
      if (res.delivered) toast.success(`We sent a 6-digit code to ${res.email}`)
      window.location.assign(res.delivered ? res.next : `${res.next}?delivery=failed`)
    } catch (err) {
      setPending(false)
      const a = err instanceof ApiError ? err : null
      const msg = a?.message ?? 'Something went wrong. Please try again.'
      toast.error(msg)
      if (!a) return
      if (a.code === 'setup_link_invalid') setErrors({ setupKey: 'This key is invalid, expired or already used.' })
      else if (a.code === 'business_name_invalid') setErrors({ businessName: msg })
      else if (a.code === 'email_taken' || /email/i.test(msg)) setErrors({ email: msg })
      else if (/password/i.test(msg)) setErrors({ password: msg })
      else if (/mobile|phone|number/i.test(msg)) setErrors({ mobile: msg })
      else if (/name/i.test(msg)) setErrors({ fullName: msg })
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {kind === 'owner' ? (
        <TextField
          label="Setup key"
          icon={KeyRound}
          value={setupKey}
          onChange={(v) => {
            setSetupKey(v)
            clear('setupKey')
          }}
          error={errors.setupKey}
          hint={
            <>
              Run <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px]">pnpm auth:owner-setup</code> on the computer that runs the site.
            </>
          }
          autoComplete="off"
          spellCheck={false}
          className="mb-5"
        />
      ) : null}
      {kind === 'owner' ? (
        <TextField
          label="Business name"
          icon={Building2}
          value={businessName}
          onChange={(v) => {
            setBusinessName(v)
            clear('businessName')
          }}
          error={errors.businessName}
          hint="Shown on your website, sign-in screens and emails. You can change it later in Site Settings."
          autoComplete="organization"
          maxLength={80}
        />
      ) : null}
      <TextField
        label="Full name"
        icon={UserRound}
        value={fullName}
        onChange={(v) => {
          setFullName(v)
          clear('fullName')
        }}
        error={errors.fullName}
        autoComplete="name"
        maxLength={100}
      />
      <TextField
        label="Email address"
        icon={Mail}
        type="email"
        value={email}
        onChange={(v) => {
          setEmail(v)
          clear('email')
        }}
        error={errors.email}
        autoComplete="email"
        disabled={Boolean(fixedEmail)}
        hint={fixedEmail ? 'Your invitation is for this address.' : undefined}
      />
      <div className="grid grid-cols-[118px_1fr] gap-3">
        <TextField
          label="Code"
          icon={Globe2}
          value={countryCode}
          onChange={setCountryCode}
          list="country-codes"
          autoComplete="tel-country-code"
          maxLength={5}
          aria-label="Country calling code"
        />
        <TextField
          label="Mobile number"
          icon={Phone}
          type="tel"
          value={mobile}
          onChange={(v) => {
            setMobile(v)
            clear('mobile')
          }}
          error={errors.mobile}
          autoComplete="tel-national"
        />
      </div>
      <datalist id="country-codes">
        {COUNTRY_CODES.map(([c, n]) => (
          <option key={c + n} value={c}>
            {n}
          </option>
        ))}
      </datalist>
      <PasswordField
        value={password}
        onChange={(v) => {
          setPassword(v)
          clear('password')
        }}
        autoComplete="new-password"
        meter
        error={errors.password}
      />
      <ConfirmPasswordField
        value={confirm}
        original={password}
        onChange={(v) => {
          setConfirm(v)
          clear('confirm')
        }}
        error={errors.confirm}
      />
      <Button type="submit" pending={pending} className="mt-2 w-full">
        Create account
      </Button>
    </form>
  )
}
