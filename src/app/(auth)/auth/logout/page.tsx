'use client'

import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { api } from '@/components/auth/api'
import { AuthShell, Button } from '@/components/auth/ui'

/** Logout is a POST (CSRF-protected), never a side effect of simply visiting a URL. */
export default function LogoutPage() {
  const [pending, setPending] = useState(false)
  return (
    <AuthShell icon={LogOut} title="Sign out?" subtitle="You’ll need your password and second factor to sign in again.">
      <div className="grid grid-cols-2 gap-3">
        <Button type="button" variant="secondary" onClick={() => window.history.back()}>
          Stay signed in
        </Button>
        <Button
          type="button"
          icon={false}
          pending={pending}
          onClick={async () => {
            setPending(true)
            await api('logout').catch(() => undefined)
            toast.success('You’ve been signed out')
            window.location.assign('/auth/login')
          }}
        >
          Sign out
        </Button>
      </div>
    </AuthShell>
  )
}
