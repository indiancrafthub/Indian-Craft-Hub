'use client'

import { startAuthentication } from '@simplewebauthn/browser'
import { useState } from 'react'

import { api, ApiError } from './api'
import { Alert, Button, CodeInput, Field, inputClass } from './ui'

type Methods = { totp: boolean; passkeys: unknown[]; recoveryCodesLeft: number }

/** Second-factor step, used for sign-in and for re-authentication. */
export function SecondFactor({ methods, onDone }: { methods: Methods; onDone: (result: { next: string | null }) => void }) {
  const [mode, setMode] = useState<'totp' | 'recovery'>(methods.totp ? 'totp' : 'recovery')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function fail(err: unknown) {
    if (err instanceof ApiError && err.code === 'not_signed_in') {
      window.location.assign('/auth/login')
      return
    }
    setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Something went wrong.')
    setPending(false)
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      onDone(await api(mode === 'totp' ? 'mfa-totp' : 'mfa-recovery', { code }))
    } catch (err) {
      fail(err)
    }
  }

  async function usePasskey() {
    setError('')
    setPending(true)
    try {
      const optionsJSON = await api('mfa-passkey-options')
      const response = await startAuthentication({ optionsJSON })
      onDone(await api('mfa-passkey-verify', { response }))
    } catch (err) {
      fail(err)
    }
  }

  return (
    <div>
      <Alert>{error}</Alert>
      {methods.passkeys.length > 0 ? (
        <Button type="button" onClick={usePasskey} pending={pending} className="mb-4 w-full">
          Use your passkey
        </Button>
      ) : null}
      <form onSubmit={submitCode}>
        {mode === 'totp' ? (
          <CodeInput id="code" value={code} onChange={setCode} label="Code from your authenticator app" />
        ) : (
          <Field label="Recovery code" htmlFor="recovery" hint="Format xxxxx-xxxxx. Each code works once.">
            <input id="recovery" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className={`${inputClass} font-mono`} required />
          </Field>
        )}
        <Button type="submit" pending={pending} variant={methods.passkeys.length ? 'secondary' : 'primary'} className="w-full">
          Verify
        </Button>
      </form>
      <div className="mt-4 text-sm">
        {mode === 'totp' ? (
          <button type="button" className="text-stone-600 hover:underline" onClick={() => { setMode('recovery'); setCode('') }}>
            Use a recovery code instead
          </button>
        ) : methods.totp ? (
          <button type="button" className="text-stone-600 hover:underline" onClick={() => { setMode('totp'); setCode('') }}>
            Use your authenticator app instead
          </button>
        ) : null}
      </div>
    </div>
  )
}
