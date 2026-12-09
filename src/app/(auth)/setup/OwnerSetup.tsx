'use client'

import { useEffect, useState } from 'react'

import { api, takeFragmentToken } from '@/components/auth/api'
import { RegistrationForm } from '@/components/auth/RegistrationForm'
import { Alert, Card } from '@/components/auth/ui'

export function OwnerSetup() {
  const [state, setState] = useState<'checking' | 'ok' | 'owner_exists' | 'invalid'>('checking')
  const [token, setToken] = useState('')

  useEffect(() => {
    const t = takeFragmentToken()
    if (!t) {
      setState('invalid')
      return
    }
    setToken(t)
    api<{ ok: boolean; reason?: string }>('setup-check', { token: t })
      .then((r) => setState(r.ok ? 'ok' : r.reason === 'owner_exists' ? 'owner_exists' : 'invalid'))
      .catch(() => setState('invalid'))
  }, [])

  if (state === 'checking') return <Card title="Checking your setup link…">{null}</Card>
  if (state === 'owner_exists') {
    return (
      <Card title="Already set up">
        <Alert kind="info">This site already has an owner. Ask them to invite you from Staff &amp; invitations.</Alert>
      </Card>
    )
  }
  if (state === 'invalid') {
    return (
      <Card title="Setup link not valid">
        <Alert>This link is invalid, expired (links last 30 minutes) or already used.</Alert>
        <p className="text-sm text-stone-600">
          On the computer running the site, run <code className="rounded bg-stone-100 px-1">pnpm auth:owner-setup</code> to get a new link.
        </p>
      </Card>
    )
  }
  return (
    <Card title="Create the owner account" subtitle="You’ll confirm your email, then set up two-step verification.">
      <RegistrationForm kind="owner" token={token} />
    </Card>
  )
}
