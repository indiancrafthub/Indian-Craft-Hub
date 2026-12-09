'use client'

import { LockKeyhole } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError, safeNext } from '@/components/auth/api'
import { SecondFactor } from '@/components/auth/SecondFactor'
import { AuthShell, Button, PasswordField, Skeleton, TextLink } from '@/components/auth/ui'

type Methods = { totp: boolean; passkeys: unknown[]; recoveryCodesLeft: number }
type Me = { signedIn: boolean; stage?: string; reauthPasswordDone?: boolean; mfa?: Methods }

/** Recent re-authentication (password + second factor) for sensitive changes. */
export default function ReauthPage() {
  const [me, setMe] = useState<Me | null>(null)
  const [step, setStep] = useState<'password' | 'factor'>('password')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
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
    setPending(true)
    try {
      await api('reauth-password', { password })
      setStep('factor')
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Something went wrong.'
      setError('Incorrect password.')
      setPassword('')
      toast.error('Password does not match', { description: msg })
    } finally {
      setPending(false)
    }
  }

  if (me && (!me.signedIn || me.stage !== 'full' || !me.mfa)) {
    return (
      <AuthShell icon={LockKeyhole} title="Please sign in" subtitle="Your session has ended." footer={<TextLink href="/auth/login">Go to sign in</TextLink>}>
        {null}
      </AuthShell>
    )
  }
  return (
    <AuthShell icon={LockKeyhole} title="Confirm it’s you" subtitle="Needed for security changes. Valid for 10 minutes." footer={<TextLink href={next}>Cancel</TextLink>}>
      {!me?.mfa ? (
        <Skeleton />
      ) : step === 'password' ? (
        <form onSubmit={submitPassword}>
          <PasswordField value={password} onChange={(v) => { setPassword(v); setError(undefined) }} autoComplete="current-password" error={error} />
          <Button type="submit" pending={pending} className="mt-2 w-full">
            Continue
          </Button>
        </form>
      ) : (
        <SecondFactor
          methods={me.mfa}
          onDone={() => {
            toast.success('Identity confirmed')
            window.location.assign(next)
          }}
        />
      )}
    </AuthShell>
  )
}
