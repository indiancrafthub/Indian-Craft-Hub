import { redirect } from 'next/navigation'

import { authEntry } from '@/auth/registration'

export const dynamic = 'force-dynamic'

/** /auth opens on Register until the Super Admin exists, then on Login. */
export default async function AuthIndex() {
  redirect((await authEntry()) === 'register' ? '/auth/register' : '/auth/login')
}
