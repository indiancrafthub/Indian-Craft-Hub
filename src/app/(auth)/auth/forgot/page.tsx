'use client'

import { useState } from 'react'

import { api, ApiError } from '@/components/auth/api'
import { Alert, Button, Card, CodeInput, Field, inputClass, PasswordInput } from '@/components/auth/ui'

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'email' | 'reset' | 'done'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [pending, setPending] = useState(false)

  async function requestCode(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      const res = await api<{ message: string }>('forgot-password', { email })
      setInfo(res.message)
      setStep('reset')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setPending(false)
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      const res = await api<{ message: string }>('reset-password', { email, code, password })
      setInfo(res.message)
      setStep('done')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Card title="Reset your password" subtitle="Your two-step verification stays on: you’ll still need it to sign in.">
      <Alert>{error}</Alert>
      <Alert kind="info">{info}</Alert>
      {step === 'email' ? (
        <form onSubmit={requestCode}>
          <Field label="Email" htmlFor="email">
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className={inputClass} />
          </Field>
          <Button type="submit" pending={pending} className="w-full">
            Email me a code
          </Button>
        </form>
      ) : null}
      {step === 'reset' ? (
        <form onSubmit={reset}>
          <CodeInput id="code" value={code} onChange={setCode} />
          <Field label="New password" htmlFor="password" hint="At least 15 characters.">
            <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" minLength={15} />
          </Field>
          <Button type="submit" pending={pending} className="w-full">
            Set new password
          </Button>
        </form>
      ) : null}
      {step === 'done' ? (
        <a href="/auth/login" className="inline-block rounded-lg bg-orange-800 px-4 py-2 text-sm font-semibold text-white">
          Go to sign in
        </a>
      ) : null}
    </Card>
  )
}
