'use client'

import { useEffect, useState } from 'react'

import { api } from '@/components/auth/api'
import { SecondFactor } from '@/components/auth/SecondFactor'
import { Alert, Card } from '@/components/auth/ui'

type Me = { signedIn: boolean; stage?: string; mfa?: { totp: boolean; passkeys: unknown[]; recoveryCodesLeft: number } }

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

  if (!me) return <Card title="Loading…">{null}</Card>
  if (!me.signedIn || me.stage !== 'mfa' || !me.mfa) {
    return (
      <Card title="Sign in again">
        <Alert>Your sign-in took too long or has ended. <a className="underline" href="/auth/login">Start again</a>.</Alert>
      </Card>
    )
  }
  return (
    <Card title="Two-step verification" subtitle="Confirm it’s you to open the dashboard.">
      <SecondFactor methods={me.mfa} onDone={(r) => window.location.assign(r.next ?? '/admin')} />
    </Card>
  )
}
