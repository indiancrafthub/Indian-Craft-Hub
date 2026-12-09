'use client'

import { useCallback, useEffect, useState } from 'react'

import { api, ApiError } from '@/components/auth/api'
import { Alert, Button, Card, CodeInput, Field, inputClass } from '@/components/auth/ui'

type Status = { email: string; canChangeEmail: boolean; resendInSeconds: number }

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<Status | null>(null)
  const [fatal, setFatal] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [pending, setPending] = useState(false)
  const [wait, setWait] = useState(0)
  const [editing, setEditing] = useState(false)
  const [newEmail, setNewEmail] = useState('')

  const load = useCallback(async () => {
    try {
      const s = await api<Status>('registration-status')
      setStatus(s)
      setWait(s.resendInSeconds)
    } catch (err) {
      setFatal(err instanceof ApiError ? err.message : 'Your sign-up session has expired.')
    }
  }, [])

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('delivery') === 'failed') {
      setError('We couldn’t send the email. Check the address, then use “Send a new code”.')
    }
    void load()
  }, [load])

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    setPending(true)
    try {
      const res = await api<{ next: string }>('registration-verify', { code })
      window.location.assign(res.next)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
      setPending(false)
    }
  }

  async function resend() {
    setError('')
    setInfo('')
    try {
      const res = await api<{ delivered: boolean; resendInSeconds: number }>('registration-resend')
      setCode('')
      setWait(res.resendInSeconds)
      if (res.delivered) setInfo('A new code is on its way. Earlier codes no longer work.')
      else setError('We couldn’t send the email. Try again in a moment.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
      if (err instanceof ApiError && typeof err.data.retryAfterSeconds === 'number') setWait(Math.min(err.data.retryAfterSeconds, 3600))
    }
  }

  async function changeEmail(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    try {
      const res = await api<{ email: string; delivered: boolean; resendInSeconds: number }>('registration-change-email', { email: newEmail })
      setStatus((s) => (s ? { ...s, email: res.email } : s))
      setEditing(false)
      setCode('')
      setWait(res.resendInSeconds)
      if (res.delivered) setInfo(`We sent a new code to ${res.email}.`)
      else setError('We couldn’t send the email to that address. Check it and try again.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
    }
  }

  if (fatal) {
    return (
      <Card title="Sign-up expired">
        <Alert>{fatal}</Alert>
      </Card>
    )
  }
  if (!status) return <Card title="Loading…">{null}</Card>

  return (
    <Card title="Check your email" subtitle={<>We sent a 6-digit code to <strong>{status.email}</strong>. It expires in 5 minutes.</>}>
      <Alert>{error}</Alert>
      <Alert kind="info">{info}</Alert>
      <form onSubmit={verify}>
        <CodeInput id="code" value={code} onChange={setCode} />
        <Button type="submit" pending={pending} className="w-full">
          Verify email
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button type="button" onClick={resend} disabled={wait > 0} className="font-medium text-orange-800 hover:underline disabled:text-stone-400 disabled:no-underline">
          {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
        </button>
        {status.canChangeEmail ? (
          <button type="button" onClick={() => setEditing((v) => !v)} className="text-stone-600 hover:underline">
            Wrong email?
          </button>
        ) : null}
      </div>
      {editing ? (
        <form onSubmit={changeEmail} className="mt-4 border-t border-stone-200 pt-4">
          <Field label="Correct email address" htmlFor="newEmail">
            <input id="newEmail" type="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required className={inputClass} />
          </Field>
          <Button type="submit" variant="secondary" disabled={wait > 0}>
            {wait > 0 ? `Update email in ${wait}s` : 'Update email and send code'}
          </Button>
        </form>
      ) : null}
    </Card>
  )
}
