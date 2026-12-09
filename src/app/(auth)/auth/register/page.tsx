import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { authEntry } from '@/auth/registration'

import { RegisterOwner } from './RegisterOwner'

export const metadata: Metadata = { title: 'Create the Super Admin account' }
export const dynamic = 'force-dynamic'

export default async function RegisterPage() {
  // Registration exists only until the Super Admin is set up; after that everyone signs in.
  if ((await authEntry()) === 'login') redirect('/auth/login')
  return <RegisterOwner />
}
