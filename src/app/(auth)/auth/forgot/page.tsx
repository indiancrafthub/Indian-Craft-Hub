'use client'

import { KeyRound, Mail, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api } from '@/components/auth/api'
import { passwordRulesMessage } from '@/lib/passwordRules'
import { AuthShell, Button, ConfirmPasswordField, OtpInput, PasswordField, SuccessCheck, TextField, TextLink, toastError } from '@/components/auth/ui'

const STEPS = ['Email', 'New password', 'Done']

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string>()
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pwError, setPwError] = useState<string>()
  const [confirmError, setConfirmError] = useState<string>()
  const [pending, setPending] = useState(false)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  async function requestCode(e?: React.FormEvent) {
    e?.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError('Enter a valid email address.')
      toast.error('Enter a valid email address.')
      return
    }
    setPending(true)
    try {
      const res = await api<{ message: string; resendInSeconds: number }>('forgot-password', { email })
      toast.success(res.message)
      setWait(res.resendInSeconds ?? 60)
      setCode('')
      setStep(1)
    } catch (err) {
      const a = toastError(err)
      if (a?.code === 'not_registered') setEmailError('No account with this email.')
      if (a && typeof a.data.retryAfterSeconds === 'number') setWait(Math.min(a.data.retryAfterSeconds, 3600))
    } finally {
      setPending(false)
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{6}$/.test(code)) {
      setCodeError(true)
      toast.error('Enter the 6-digit code from the email.')
      return
    }
    const rules = passwordRulesMessage(password)
    if (rules) {
      setPwError(rules)
      toast.error(rules)
      return
    }
    if (confirm !== password) {
      setConfirmError('Passwords do not match.')
      toast.error('Passwords do not match')
      return
    }
    setPending(true)
    try {
      const res = await api<{ message: string }>('reset-password', { email, code, password })
      toast.success(res.message)
      setStep(2)
    } catch (err) {
      const a = toastError(err)
      if (a && /code/i.test(a.message)) {
        setCodeError(true)
        setCode('')
      } else if (a && /password/i.test(a.message)) setPwError(a.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell
      icon={step === 2 ? undefined : KeyRound}
      title={step === 2 ? 'Password updated' : 'Reset your password'}
      subtitle={
        step === 0 ? (
          'Enter your account email and we’ll send you a 6-digit code.'
        ) : step === 1 ? (
          <>
            Enter the code sent to <strong className="text-stone-800">{email}</strong> and choose a new password.
          </>
        ) : (
          'Sign in with your new password. Your two-step verification is unchanged.'
        )
      }
      steps={STEPS}
      step={step}
      footer={step < 2 ? <>Remembered it? <TextLink href="/auth/login">Back to sign in</TextLink></> : undefined}
    >
      {step === 0 ? (
        <form onSubmit={requestCode} noValidate>
          <TextField label="Email address" icon={Mail} type="email" value={email} onChange={(v) => { setEmail(v); setEmailError(undefined) }} error={emailError} autoComplete="username" autoFocus />
          <Button type="submit" pending={pending} className="mt-2 w-full">
            Send code
          </Button>
        </form>
      ) : null}

      {step === 1 ? (
        <form onSubmit={reset} noValidate className="animate-fade-up">
          <OtpInput value={code} onChange={(v) => { setCode(v); setCodeError(false) }} error={codeError} />
          <PasswordField label="New password" value={password} onChange={(v) => { setPassword(v); setPwError(undefined) }} autoComplete="new-password" meter error={pwError} />
          <ConfirmPasswordField value={confirm} original={password} onChange={(v) => { setConfirm(v); setConfirmError(undefined) }} error={confirmError} />
          <Button type="submit" pending={pending} className="mt-2 w-full">
            Update password
          </Button>
          <button type="button" onClick={() => requestCode()} disabled={wait > 0} className="group mx-auto mt-5 flex items-center gap-2 text-sm font-semibold text-rose-600 disabled:text-stone-400">
            <RefreshCw className="size-4 transition-transform duration-500 group-hover:rotate-180" />
            {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
          </button>
        </form>
      ) : null}

      {step === 2 ? (
        <div className="text-center">
          <SuccessCheck />
          <Button type="button" className="w-full" onClick={() => window.location.assign('/auth/login')}>
            Go to sign in
          </Button>
        </div>
      ) : null}
    </AuthShell>
  )
}
