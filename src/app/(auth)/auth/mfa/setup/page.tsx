'use client'

import { startRegistration } from '@simplewebauthn/browser'
import { useEffect, useState } from 'react'

import { api, ApiError } from '@/components/auth/api'
import { RecoveryCodes } from '@/components/auth/RecoveryCodes'
import { Alert, Button, Card, CodeInput, Field, inputClass } from '@/components/auth/ui'

type Me = { signedIn: boolean; stage?: string; user?: { status: string; name: string }; mfa?: { totp: boolean; passkeys: unknown[] } }
type Done = { next: string; recoveryCodes?: string[] }

export default function MfaSetupPage() {
  const [me, setMe] = useState<Me | null>(null)
  const [mode, setMode] = useState<'choose' | 'totp' | 'passkey'>('choose')
  const [totp, setTotp] = useState<{ qrSvg: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [keyName, setKeyName] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState<Done | null>(null)

  useEffect(() => {
    api<Me>('me').then(setMe).catch(() => setMe({ signedIn: false }))
  }, [])

  function handle(err: unknown) {
    if (err instanceof ApiError && err.code === 'reauth_required') {
      window.location.assign('/auth/reauth?next=/auth/mfa/setup')
      return
    }
    if (err instanceof ApiError && err.code === 'not_signed_in') {
      window.location.assign('/auth/login')
      return
    }
    setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Something went wrong.')
  }

  async function chooseTotp() {
    setError('')
    setPending(true)
    try {
      setTotp(await api<{ qrSvg: string; secret: string }>('totp-start'))
      setMode('totp')
    } catch (err) {
      handle(err)
    } finally {
      setPending(false)
    }
  }

  async function confirmTotp(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      finish(await api<Done>('totp-confirm', { code }))
    } catch (err) {
      handle(err)
      setPending(false)
    }
  }

  async function addPasskey(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      const optionsJSON = await api('passkey-register-options')
      const response = await startRegistration({ optionsJSON })
      finish(await api<Done>('passkey-register-verify', { response, name: keyName || 'Passkey' }))
    } catch (err) {
      handle(err)
      setPending(false)
    }
  }

  function finish(result: Done) {
    if (result.recoveryCodes?.length) setDone(result)
    else window.location.assign(result.next)
  }

  if (!me) return <Card title="Loading…">{null}</Card>
  if (!me.signedIn) {
    return (
      <Card title="Please sign in">
        <Alert>Your session has ended. <a className="underline" href="/auth/login">Sign in</a> to continue setting up your account.</Alert>
      </Card>
    )
  }
  if (done?.recoveryCodes) {
    return (
      <Card title="Your account is ready" subtitle="Two-step verification is on.">
        <RecoveryCodes codes={done.recoveryCodes} next={done.next} nextLabel="Go to the dashboard" />
      </Card>
    )
  }

  const pendingAccount = me.user?.status === 'pending_mfa'

  return (
    <Card
      title={pendingAccount ? 'Set up two-step verification' : 'Add a sign-in method'}
      subtitle={pendingAccount ? 'Staff accounts need a second factor before they can open the dashboard.' : 'Replacing your authenticator app removes the old one.'}
    >
      <Alert>{error}</Alert>
      {mode === 'choose' ? (
        <div className="grid gap-3">
          <Button type="button" onClick={() => setMode('passkey')}>
            Use a passkey (fingerprint, face or security key)
          </Button>
          <Button type="button" variant="secondary" onClick={chooseTotp} pending={pending}>
            Use an authenticator app
          </Button>
        </div>
      ) : null}

      {mode === 'totp' && totp ? (
        <form onSubmit={confirmTotp}>
          <p className="mb-3 text-sm text-stone-600">Scan this QR code with Google Authenticator, Microsoft Authenticator, 1Password or similar.</p>
          {/* SVG generated on our server by the qrcode library from the otpauth:// URI. */}
          <div className="mx-auto mb-3 w-56" dangerouslySetInnerHTML={{ __html: totp.qrSvg }} />
          <details className="mb-4 text-sm">
            <summary className="cursor-pointer text-stone-600">Can’t scan? Enter this key instead</summary>
            <code className="mt-2 block break-all rounded bg-stone-100 p-2 font-mono">{totp.secret}</code>
          </details>
          <CodeInput id="totp" value={code} onChange={setCode} label="Code from the app" />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setMode('choose')}>
              Back
            </Button>
            <Button type="submit" pending={pending} className="flex-1">
              Verify and turn on
            </Button>
          </div>
        </form>
      ) : null}

      {mode === 'passkey' ? (
        <form onSubmit={addPasskey}>
          <Field label="Name this passkey" htmlFor="keyName" hint="For example “Work laptop” or “YubiKey”.">
            <input id="keyName" value={keyName} onChange={(e) => setKeyName(e.target.value)} maxLength={60} className={inputClass} />
          </Field>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setMode('choose')}>
              Back
            </Button>
            <Button type="submit" pending={pending} className="flex-1">
              Create passkey
            </Button>
          </div>
        </form>
      ) : null}
    </Card>
  )
}
