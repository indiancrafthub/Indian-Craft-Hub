'use client'

import { useState } from 'react'

import { api, ApiError } from './api'
import { Alert, Button, Field, inputClass, PasswordInput } from './ui'

/** Shared by owner setup and invitation sign-up. The server decides the role; the form never sends one. */
export function RegistrationForm({ kind, token, fixedEmail }: { kind: 'owner' | 'invite'; token: string; fixedEmail?: string }) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState(fixedEmail ?? '')
  const [countryCode, setCountryCode] = useState('+91')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const length = [...password].length

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      const body: Record<string, unknown> = { token, fullName, countryCode, mobile, password }
      if (kind === 'owner') body.email = email
      const res = await api<{ next: string; delivered: boolean }>(kind === 'owner' ? 'register-owner' : 'register-invite', body)
      window.location.assign(res.delivered ? res.next : `${res.next}?delivery=failed`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Alert>{error}</Alert>
      <Field label="Full name" htmlFor="fullName">
        <input id="fullName" name="fullName" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={100} className={inputClass} />
      </Field>
      <Field label="Email" htmlFor="email" hint={fixedEmail ? 'This invitation is for this address.' : 'We’ll send a 6-digit code to confirm it.'}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={Boolean(fixedEmail)}
          disabled={Boolean(fixedEmail)}
          required
          className={inputClass}
        />
      </Field>
      <Field label="Mobile number" htmlFor="mobile" hint="Include your country code. Used for contact only; not verified.">
        <div className="flex gap-2">
          <input
            id="countryCode"
            name="countryCode"
            aria-label="Country calling code"
            autoComplete="tel-country-code"
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            className={`${inputClass} w-24`}
            maxLength={5}
            required
          />
          <input id="mobile" name="mobile" type="tel" autoComplete="tel-national" value={mobile} onChange={(e) => setMobile(e.target.value)} required className={inputClass} />
        </div>
      </Field>
      <Field
        label="Password"
        htmlFor="password"
        hint={
          <>
            At least 15 characters (up to 128). A passphrase of a few unrelated words is ideal; paste from your password manager is fine.{' '}
            <span className={length >= 15 ? 'text-emerald-700' : ''}>{length} characters</span>
          </>
        }
      >
        <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" minLength={15} />
      </Field>
      <Button type="submit" pending={pending} className="mt-2 w-full">
        Continue
      </Button>
    </form>
  )
}
