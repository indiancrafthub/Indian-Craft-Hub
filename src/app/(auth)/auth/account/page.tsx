'use client'

import { useEffect, useState } from 'react'

import { api, ApiError } from '@/components/auth/api'
import { RecoveryCodes } from '@/components/auth/RecoveryCodes'
import { Alert, Button, CodeInput, Field, inputClass } from '@/components/auth/ui'

type Passkey = { id: string; name: string; createdAt: string; lastUsedAt: string | null }
type Me = {
  signedIn: boolean
  stage?: string
  reauthRecent?: boolean
  user?: { name: string; email: string; role: string; status: string }
  mfa?: { totp: boolean; passkeys: Passkey[]; recoveryCodesLeft: number }
}

const reauth = () => window.location.assign('/auth/reauth?next=/auth/account')

export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [codes, setCodes] = useState<string[] | null>(null)
  const [newEmail, setNewEmail] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [emailStep, setEmailStep] = useState<'idle' | 'code'>('idle')

  const load = () =>
    api<Me>('me')
      .then((m) => {
        if (!m.signedIn || m.stage !== 'full') window.location.assign('/auth/login')
        else setMe(m)
      })
      .catch(() => window.location.assign('/auth/login'))

  useEffect(() => {
    void load()
  }, [])

  async function run(action: string, body: Record<string, unknown> = {}, ok?: string) {
    setError('')
    setInfo('')
    try {
      const res = await api(action, body)
      if (ok) setInfo(ok)
      await load()
      return res
    } catch (err) {
      if (err instanceof ApiError && err.code === 'reauth_required') reauth()
      else setError(err instanceof ApiError ? err.message : 'Something went wrong.')
      return null
    }
  }

  if (!me?.user || !me.mfa) return <div className="mx-auto max-w-2xl text-stone-600">Loading…</div>
  if (codes) {
    return (
      <section className="mx-auto max-w-md rounded-2xl border border-stone-200 bg-white p-6">
        <h1 className="mb-4 font-serif text-2xl">New recovery codes</h1>
        <p className="mb-4 text-sm text-stone-600">Your previous codes no longer work.</p>
        <RecoveryCodes codes={codes} next="/auth/account" nextLabel="Done" />
      </section>
    )
  }

  const box = 'mb-6 rounded-2xl border border-stone-200 bg-white p-6'
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-serif text-3xl text-stone-900">Account security</h1>
        <a href="/admin" className="text-sm text-orange-800 hover:underline">
          ← Dashboard
        </a>
      </div>
      <Alert>{error}</Alert>
      <Alert kind="success">{info}</Alert>
      <Alert kind="info">
        {me.reauthRecent ? 'You recently confirmed your identity, so you can make security changes for a few minutes.' : (
          <>Security changes need you to confirm it’s you first. <button className="underline" onClick={reauth}>Confirm now</button></>
        )}
      </Alert>

      <section className={box}>
        <h2 className="mb-1 text-lg font-semibold">{me.user.name}</h2>
        <p className="text-sm text-stone-600">
          {me.user.email} · {me.user.role.replace('_', ' ')}
        </p>
      </section>

      <section className={box}>
        <h2 className="mb-3 text-lg font-semibold">Two-step verification</h2>
        <ul className="mb-4 space-y-2 text-sm">
          <li>Authenticator app: {me.mfa.totp ? 'On' : 'Not set up'}</li>
          {me.mfa.passkeys.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span>Passkey: {p.name}</span>
              <Button variant="secondary" type="button" onClick={() => run('passkey-remove', { id: p.id }, 'Passkey removed.')}>
                Remove
              </Button>
            </li>
          ))}
          <li>Unused recovery codes: {me.mfa.recoveryCodesLeft}</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => (me.reauthRecent ? window.location.assign('/auth/mfa/setup') : reauth())}>
            {me.mfa.totp ? 'Replace authenticator / add passkey' : 'Add authenticator / passkey'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={async () => {
              const res = await run('recovery-regenerate')
              if (res?.recoveryCodes) setCodes(res.recoveryCodes)
            }}
          >
            New recovery codes
          </Button>
        </div>
      </section>

      <section className={box}>
        <h2 className="mb-3 text-lg font-semibold">Change email</h2>
        {emailStep === 'idle' ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (await run('email-change-start', { email: newEmail }, `We sent a code to ${newEmail}.`)) setEmailStep('code')
            }}
          >
            <Field label="New email" htmlFor="newEmail">
              <input id="newEmail" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required className={inputClass} />
            </Field>
            <Button type="submit" variant="secondary">
              Send code
            </Button>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (await run('email-change-confirm', { email: newEmail, code: emailCode }, 'Email updated.')) {
                setEmailStep('idle')
                setEmailCode('')
              }
            }}
          >
            <CodeInput id="emailCode" value={emailCode} onChange={setEmailCode} />
            <Button type="submit">Confirm new email</Button>
          </form>
        )}
      </section>

      <section className={box}>
        <h2 className="mb-3 text-lg font-semibold">Sessions</h2>
        <Button
          type="button"
          variant="danger"
          onClick={async () => {
            await run('logout-everywhere')
            window.location.assign('/auth/login')
          }}
        >
          Sign out everywhere
        </Button>
      </section>
    </div>
  )
}
