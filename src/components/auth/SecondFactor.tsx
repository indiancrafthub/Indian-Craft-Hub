'use client'

import { startAuthentication } from '@simplewebauthn/browser'
import { Fingerprint, LifeBuoy, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from './api'
import { Button, Divider, OtpInput, TextField, toastError } from './ui'

type Methods = { totp: boolean; passkeys: unknown[]; recoveryCodesLeft: number }

/** Second-factor step, used for sign-in and for re-authentication. */
export function SecondFactor({ methods, onDone }: { methods: Methods; onDone: (result: { next: string | null }) => void }) {
  const [mode, setMode] = useState<'totp' | 'recovery'>(methods.totp ? 'totp' : 'recovery')
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState(false)
  const [pending, setPending] = useState(false)

  function fail(err: unknown) {
    setPending(false)
    setCodeError(true)
    setCode('')
    if (err instanceof ApiError && err.code === 'not_signed_in') {
      toast.error(err.message)
      window.location.assign('/auth/login')
      return
    }
    toastError(err)
  }

  async function submitCode(value = code) {
    if (mode === 'totp' && !/^\d{6}$/.test(value)) {
      setCodeError(true)
      toast.error('Enter the 6-digit code from your authenticator app.')
      return
    }
    setPending(true)
    try {
      onDone(await api(mode === 'totp' ? 'mfa-totp' : 'mfa-recovery', { code: value }))
    } catch (err) {
      fail(err)
    }
  }

  async function usePasskey() {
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
      {methods.passkeys.length > 0 ? (
        <>
          <Button type="button" onClick={usePasskey} pending={pending} icon={false} className="w-full">
            <Fingerprint className="size-5" /> Use your passkey
          </Button>
          <Divider>or</Divider>
        </>
      ) : null}
      <form
        key={mode}
        className="animate-fade-up"
        onSubmit={(e) => {
          e.preventDefault()
          void submitCode()
        }}
      >
        {mode === 'totp' ? (
          <>
            <p className="mb-3 flex items-center gap-2 text-sm font-medium text-stone-700">
              <Smartphone className="size-4 text-rose-500" /> Code from your authenticator app
            </p>
            <OtpInput value={code} onChange={(v) => { setCode(v); setCodeError(false) }} onComplete={(c) => void submitCode(c)} error={codeError} autoFocus={methods.passkeys.length === 0} label="Authenticator code" />
          </>
        ) : (
          <TextField label="Recovery code (xxxxx-xxxxx)" icon={LifeBuoy} value={code} onChange={(v) => { setCode(v); setCodeError(false) }} autoComplete="one-time-code" className="font-mono" spellCheck={false} error={codeError ? 'That recovery code didn’t work.' : undefined} />
        )}
        <Button type="submit" pending={pending} variant={methods.passkeys.length ? 'secondary' : 'primary'} className="w-full">
          Verify
        </Button>
      </form>
      <div className="mt-5 text-center text-sm">
        {mode === 'totp' ? (
          <button type="button" className="font-medium text-stone-500 transition hover:text-stone-900" onClick={() => { setMode('recovery'); setCode(''); setCodeError(false) }}>
            Lost your phone? Use a recovery code
          </button>
        ) : methods.totp ? (
          <button type="button" className="font-medium text-stone-500 transition hover:text-stone-900" onClick={() => { setMode('totp'); setCode(''); setCodeError(false) }}>
            Use your authenticator app instead
          </button>
        ) : null}
      </div>
    </div>
  )
}
