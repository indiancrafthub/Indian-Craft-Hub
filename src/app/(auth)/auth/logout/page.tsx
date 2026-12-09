'use client'

import { useState } from 'react'

import { api } from '@/components/auth/api'
import { Button, Card } from '@/components/auth/ui'

/** Logout is a POST (CSRF-protected), never a side effect of simply visiting a URL. */
export default function LogoutPage() {
  const [pending, setPending] = useState(false)
  return (
    <Card title="Sign out?">
      <div className="flex gap-2">
        <Button
          type="button"
          pending={pending}
          onClick={async () => {
            setPending(true)
            await api('logout').catch(() => undefined)
            window.location.assign('/auth/login')
          }}
        >
          Sign out
        </Button>
        <Button type="button" variant="secondary" onClick={() => window.history.back()}>
          Cancel
        </Button>
      </div>
    </Card>
  )
}
