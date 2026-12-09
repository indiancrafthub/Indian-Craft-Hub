'use client'

import { useEffect, useState } from 'react'

import { api, takeFragmentToken } from '@/components/auth/api'
import { RegistrationForm } from '@/components/auth/RegistrationForm'
import { Alert, Card } from '@/components/auth/ui'

type Invite = { ok: boolean; email?: string; roleLabel?: string }

export default function InvitePage() {
  const [token, setToken] = useState('')
  const [invite, setInvite] = useState<Invite | null>(null)

  useEffect(() => {
    const t = takeFragmentToken()
    if (!t) {
      setInvite({ ok: false })
      return
    }
    setToken(t)
    api<Invite>('invite-check', { token: t })
      .then(setInvite)
      .catch(() => setInvite({ ok: false }))
  }, [])

  if (!invite) return <Card title="Checking your invitation…">{null}</Card>
  if (!invite.ok) {
    return (
      <Card title="Invitation not valid">
        <Alert>This invitation is invalid, expired (invitations last 72 hours) or already used. Ask for a new one.</Alert>
      </Card>
    )
  }
  return (
    <Card title={`Join as ${invite.roleLabel}`} subtitle={<>Invitation for <strong>{invite.email}</strong>.</>}>
      <RegistrationForm kind="invite" token={token} fixedEmail={invite.email} />
    </Card>
  )
}
