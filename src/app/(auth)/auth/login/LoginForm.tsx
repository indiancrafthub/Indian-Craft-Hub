'use client'

import { LogIn, Mail } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/components/auth/api'
import { AuthShell, Button, PasswordField, TextField } from '@/components/auth/ui'

export function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [pending, setPending] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Enter a valid email address.'
    if (!password) errs.password = 'Enter your password.'
    setErrors(errs)
    if (errs.email || errs.password) {
      toast.error(errs.email ?? errs.password!)
      return
    }
    setPending(true)
    try {
      const res = await api<{ next: string }>('login', { email, password })
      toast.success(res.next === '/auth/mfa/setup' ? 'Password verified. Let’s secure your account.' : 'Password verified')
      window.location.assign(res.next)
    } catch (err) {
      setPending(false)
      const a = err instanceof ApiError ? err : null
      const msg = a?.message ?? 'Something went wrong. Please try again.'
      if (a?.code === 'not_registered') {
        setErrors({ email: 'No account with this email.' })
        toast.error('You are not registered', { description: msg })
      } else if (a?.code === 'wrong_password') {
        setErrors({ password: 'Incorrect password.' })
        setPassword('')
        toast.error('Password does not match', { description: 'Check it and try again, or reset it.' })
      } else {
        toast.error(msg)
      }
    }
  }

  return (
    <AuthShell
      icon={LogIn}
      title="Welcome back"
      subtitle="Sign in with your email and password."
      footer={<>Need access? Ask the Super Admin to invite you.</>}
    >
      <form onSubmit={submit} noValidate>
        <TextField
          label="Email address"
          icon={Mail}
          type="email"
          value={email}
          onChange={(v) => {
            setEmail(v)
            setErrors((x) => ({ ...x, email: undefined }))
          }}
          error={errors.email}
          autoComplete="username"
          autoFocus
        />
        <PasswordField
          value={password}
          onChange={(v) => {
            setPassword(v)
            setErrors((x) => ({ ...x, password: undefined }))
          }}
          autoComplete="current-password"
          error={errors.password}
        />
        <div className="-mt-1 mb-6 flex justify-end">
          <Link href="/auth/forgot" className="text-sm font-semibold text-rose-600 transition hover:text-rose-700">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" pending={pending} className="w-full">
          Sign in
        </Button>
      </form>
    </AuthShell>
  )
}
