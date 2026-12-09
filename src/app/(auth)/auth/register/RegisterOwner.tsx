'use client'

import { Crown } from 'lucide-react'
import { useEffect, useState } from 'react'

import { takeFragmentToken } from '@/components/auth/api'
import { RegistrationForm } from '@/components/auth/RegistrationForm'
import { AuthShell, Skeleton } from '@/components/auth/ui'

export const SIGNUP_STEPS = ['Account', 'Verify email', 'Secure', 'Done']

export function RegisterOwner() {
  const [token, setToken] = useState<string | null>(null)

  useEffect(() => {
    // A key in the link (#t=…) pre-fills the field and is then removed from the address bar.
    setToken(takeFragmentToken() ?? '')
  }, [])

  return (
    <AuthShell
      icon={Crown}
      title="Create your account"
      subtitle="Set up the Super Admin account. You’ll verify your email, then protect the account with two-step sign-in."
      steps={SIGNUP_STEPS}
      step={0}
    >
      {token === null ? <Skeleton /> : <RegistrationForm kind="owner" token={token} />}
    </AuthShell>
  )
}
