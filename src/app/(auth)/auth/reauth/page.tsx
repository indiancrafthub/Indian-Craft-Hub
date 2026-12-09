'use client'

import { useEffect, useState } from 'react'

import { api, ApiError, safeNext } from '@/components/auth/api'
import { SecondFactor } from '@/components/auth/SecondFactor'
import { Alert, Button, Card, Field, PasswordInput } from '@/components/auth/ui'

type Methods = { totp: boolean; passkeys: unknown[]; recoveryCodesLeft: number }
type Me = { signedIn: boolean; stage?: string; reauthPasswordDone?: boolean; mfa?: Methods }

/** Recent re-authentication (password + second factor) for sensitive changes. */
export default function ReauthPage() {
  const [me, setMe] = useState<Me | null>(null)
  const [step, setStep] = useState<'password' | 'factor'>('password')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [next, setNext] = useState('/auth/account')

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get('next'), '/auth/account'))
    api<Me>('me')
      .then((m) => {
        setMe(m)
        if (m.reauthPasswordDone) setStep('factor')
      })
      .catch(() => setMe({ signedIn: false }))
  }, [])

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      await api('reauth-password', { password })
      setStep('factor')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setPending(false)
    }
  }

  if (!me) return <Card title="Loading…">{null}</Card>
  if (!me.signedIn || me.stage !== 'full' || !me.mfa) {
    return (
      <Card title="Please sign in">
        <Alert><a className="underline" href="/auth/login">Sign in</a> first.</Alert>
      </Card>
    )
  }
  return (
    <Card title="Confirm it’s you" subtitle="Needed for security changes. Valid for 10 minutes.">
      {step === 'password' ? (
        <form onSubmit={submitPassword}>
          <Alert>{error}</Alert>
          <Field label="Password" htmlFor="password">
            <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
          </Field>
          <Button type="submit" pending={pending} className="w-full">
            Continue
          </Button>
        </form>
      ) : (
        <SecondFactor methods={me.mfa} onDone={() => window.location.assign(next)} />
      )}
    </Card>
  )
}
