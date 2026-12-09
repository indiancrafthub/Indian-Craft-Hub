'use client'

import Link from 'next/link'
import { useState } from 'react'

import { api, ApiError } from '@/components/auth/api'
import { Alert, Button, Card, Field, inputClass, PasswordInput } from '@/components/auth/ui'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      const res = await api<{ next: string }>('login', { email, password })
      window.location.assign(res.next)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
      setPending(false)
    }
  }

  return (
    <Card title="Staff sign in" subtitle="Readers don’t need an account: the blog is open to everyone.">
      <Alert>{error}</Alert>
      <form onSubmit={submit}>
        <Field label="Email" htmlFor="email">
          <input id="email" name="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className={inputClass} />
        </Field>
        <Field label="Password" htmlFor="password">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <Button type="submit" pending={pending} className="w-full">
          Continue
        </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link href="/auth/forgot" className="text-orange-800 hover:underline">
          Forgot your password?
        </Link>
      </p>
    </Card>
  )
}
