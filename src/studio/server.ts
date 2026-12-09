import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import type { StaffUser } from '@/auth/roles'
import { getPayloadClient } from '@/lib/payload'
import { pagePermissions } from '@/site-pages/permissions'

/** Signed-in staff who may open the Page Studio, or a redirect to sign in. */
export async function studioUser(next: string) {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  const u = user as unknown as StaffUser | null
  if (!u || u.status !== 'active') redirect(`/auth?next=${encodeURIComponent(next)}`)
  const perms = pagePermissions(u)
  return { payload, user: u, perms }
}
