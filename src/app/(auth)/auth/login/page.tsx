import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { authEntry } from '@/auth/registration'

import { LoginForm } from './LoginForm'

export const metadata: Metadata = { title: 'Sign in' }
export const dynamic = 'force-dynamic'

export default async function LoginPage() {
  // Before the Super Admin exists there is nobody to sign in: show registration instead.
  if ((await authEntry()) === 'register') redirect('/auth/register')
  return <LoginForm />
}
