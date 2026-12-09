'use client'

import { MailOpen, TimerOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api, takeFragmentToken } from '@/components/auth/api'
import { RegistrationForm } from '@/components/auth/RegistrationForm'
import { AuthShell, Skeleton, TextLink } from '@/components/auth/ui'

type Invite = { ok: boolean; email?: string; roleLabel?: string }
const STEPS = ['Account', 'Verify email', 'Secure', 'Done']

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
      .then((r) => {
        setInvite(r)
        if (!r.ok) toast.error('This invitation is invalid, expired or already used.')
      })
      .catch(() => setInvite({ ok: false }))
  }, [])

  if (invite && !invite.ok) {
    return (
      <AuthShell icon={TimerOff} title="Invitation not valid" subtitle="Invitations last 72 hours and work once. Ask the Super Admin to send you a new one." footer={<>Already registered? <TextLink href="/auth/login">Sign in</TextLink></>}>
        {null}
      </AuthShell>
    )
  }
  return (
    <AuthShell
      icon={MailOpen}
      title={invite?.roleLabel ? `Join as ${invite.roleLabel}` : 'Accept your invitation'}
      subtitle={invite?.email ? <>You’ve been invited with <strong className="text-stone-800">{invite.email}</strong>.</> : 'Checking your invitation…'}
      steps={STEPS}
      step={0}
      footer={<>Already registered? <TextLink href="/auth/login">Sign in</TextLink></>}
    >
      {invite ? <RegistrationForm kind="invite" token={token} fixedEmail={invite.email} /> : <Skeleton />}
    </AuthShell>
  )
}
