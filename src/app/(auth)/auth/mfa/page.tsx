'use client'

import { ShieldCheck, TimerOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api } from '@/components/auth/api'
import { SecondFactor } from '@/components/auth/SecondFactor'
import { AuthShell, Skeleton, TextLink } from '@/components/auth/ui'

type Me = { signedIn: boolean; stage?: string; user?: { name: string }; mfa?: { totp: boolean; passkeys: unknown[]; recoveryCodesLeft: number } }

export default function MfaPage() {
  const [me, setMe] = useState<Me | null>(null)

  useEffect(() => {
    api<Me>('me')
      .then((m) => {
        if (m.signedIn && m.stage === 'full') window.location.assign('/admin')
        else if (m.signedIn && m.stage === 'enrol') window.location.assign('/auth/mfa/setup')
        else setMe(m)
      })
      .catch(() => setMe({ signedIn: false }))
  }, [])

  if (me && (!me.signedIn || me.stage !== 'mfa' || !me.mfa)) {
    return (
      <AuthShell icon={TimerOff} title="Sign in again" subtitle="Your sign-in took too long or has ended." footer={<TextLink href="/auth/login">Back to sign in</TextLink>}>
        {null}
      </AuthShell>
    )
  }
  return (
    <AuthShell
      icon={ShieldCheck}
      title={me?.user?.name ? `Hi ${me.user.name.split(' ')[0]}, one more step` : 'One more step'}
      subtitle="Confirm it’s you to open your dashboard."
      footer={<TextLink href="/auth/login">Use a different account</TextLink>}
    >
      {me?.mfa ? (
        <SecondFactor
          methods={me.mfa}
          onDone={(r) => {
            toast.success('Signed in. Welcome back!')
            window.location.assign(r.next ?? '/admin')
          }}
        />
      ) : (
        <Skeleton />
      )}
    </AuthShell>
  )
}
