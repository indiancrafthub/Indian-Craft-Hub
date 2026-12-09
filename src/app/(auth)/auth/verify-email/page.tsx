'use client'

import { MailCheck, PencilLine, RefreshCw, TimerOff } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/components/auth/api'
import { AuthShell, Button, cx, OtpInput, Skeleton, TextField, TextLink, toastError } from '@/components/auth/ui'

type Status = { email: string; canChangeEmail: boolean; resendInSeconds: number }
const STEPS = ['Account', 'Verify email', 'Secure', 'Done']

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<Status | null>(null)
  const [expired, setExpired] = useState(false)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState(false)
  const [pending, setPending] = useState(false)
  const [wait, setWait] = useState(0)
  const [editing, setEditing] = useState(false)
  const [newEmail, setNewEmail] = useState('')

  const load = useCallback(async () => {
    try {
      const s = await api<Status>('registration-status')
      setStatus(s)
      setWait(s.resendInSeconds)
    } catch {
      setExpired(true)
    }
  }, [])

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('delivery') === 'failed') {
      toast.error('We couldn’t send the email. Check the address, then tap “Resend code”.')
    }
    void load()
  }, [load])

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  async function verify(value = code) {
    if (!/^\d{6}$/.test(value)) {
      setCodeError(true)
      toast.error('Enter all 6 digits of the code.')
      return
    }
    setCodeError(false)
    setPending(true)
    try {
      const res = await api<{ next: string }>('registration-verify', { code: value })
      toast.success('Email verified!')
      window.location.assign(res.next)
    } catch (err) {
      setPending(false)
      setCodeError(true)
      setCode('')
      const e = toastError(err)
      if (e?.code === 'no_registration') setExpired(true)
    }
  }

  async function resend() {
    try {
      const res = await api<{ delivered: boolean; resendInSeconds: number }>('registration-resend')
      setCode('')
      setCodeError(false)
      setWait(res.resendInSeconds)
      if (res.delivered) toast.success('New code sent. Earlier codes no longer work.')
      else toast.error('We couldn’t send the email. Try again in a moment.')
    } catch (err) {
      toastError(err)
      if (err instanceof ApiError && typeof err.data.retryAfterSeconds === 'number') setWait(Math.min(err.data.retryAfterSeconds, 3600))
    }
  }

  async function changeEmail(e: React.FormEvent) {
    e.preventDefault()
    try {
      const res = await api<{ email: string; delivered: boolean; resendInSeconds: number }>('registration-change-email', { email: newEmail })
      setStatus((s) => (s ? { ...s, email: res.email } : s))
      setEditing(false)
      setCode('')
      setWait(res.resendInSeconds)
      if (res.delivered) toast.success(`Code sent to ${res.email}`)
      else toast.error('We couldn’t send the email to that address.')
    } catch (err) {
      toastError(err)
    }
  }

  if (expired) {
    return (
      <AuthShell icon={TimerOff} title="Sign-up session expired" subtitle="Start again from your setup key or invitation link." footer={<>Already registered? <TextLink href="/auth/login">Sign in</TextLink></>}>
        {null}
      </AuthShell>
    )
  }

  const pct = status ? Math.max(0, Math.min(100, (wait / 60) * 100)) : 0

  return (
    <AuthShell
      icon={MailCheck}
      title="Check your inbox"
      subtitle={status ? <>Enter the 6-digit code we sent to <strong className="text-stone-800">{status.email}</strong>. It expires in 5 minutes.</> : 'Loading…'}
      steps={STEPS}
      step={1}
    >
      {!status ? (
        <Skeleton />
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void verify()
            }}
          >
            <OtpInput value={code} onChange={(v) => { setCode(v); setCodeError(false) }} onComplete={(c) => void verify(c)} error={codeError} />
            <Button type="submit" pending={pending} className="w-full">
              Verify email
            </Button>
          </form>

          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={resend}
              disabled={wait > 0}
              className="group flex items-center gap-2 text-sm font-semibold text-rose-600 transition disabled:cursor-not-allowed disabled:text-stone-400"
            >
              {wait > 0 ? (
                <span className="relative size-5">
                  <svg viewBox="0 0 20 20" className="size-5 -rotate-90">
                    <circle cx="10" cy="10" r="8" fill="none" className="stroke-stone-200" strokeWidth="2.5" />
                    <circle cx="10" cy="10" r="8" fill="none" className="stroke-rose-500 transition-[stroke-dashoffset] duration-1000 ease-linear" strokeWidth="2.5" strokeDasharray="50.3" strokeDashoffset={50.3 - (50.3 * pct) / 100} strokeLinecap="round" />
                  </svg>
                </span>
              ) : (
                <RefreshCw className="size-4 transition-transform duration-500 group-hover:rotate-180" />
              )}
              {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
            </button>
            {status.canChangeEmail ? (
              <button type="button" onClick={() => setEditing((v) => !v)} className="flex items-center gap-1.5 text-sm font-medium text-stone-500 transition hover:text-stone-900">
                <PencilLine className="size-4" /> Wrong email?
              </button>
            ) : null}
          </div>

          <div className={cx('grid transition-all duration-500', editing ? 'mt-6 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
            <div className="overflow-hidden">
              <form onSubmit={changeEmail} className="rounded-2xl border border-stone-200 bg-white/70 p-4">
                <TextField label="Correct email address" icon={MailCheck} type="email" value={newEmail} onChange={setNewEmail} autoComplete="email" />
                <Button type="submit" variant="secondary" disabled={wait > 0} className="w-full">
                  {wait > 0 ? `Update in ${wait}s` : 'Update email & send code'}
                </Button>
              </form>
            </div>
          </div>
        </>
      )}
    </AuthShell>
  )
}
