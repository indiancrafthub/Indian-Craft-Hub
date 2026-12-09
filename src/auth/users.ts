import type { Role, UserStatus } from './config'
import { q, type Queryable } from './db'

export type UserRow = {
  id: number
  name: string
  email: string
  role: Role
  status: UserStatus
  created_at: Date
}

export const normaliseEmail = (email: string) => email.trim().toLowerCase()

export function assertEmail(email: unknown): string {
  if (typeof email !== 'string') throw new Error('email')
  const e = normaliseEmail(email)
  return e
}

export const isValidEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)

export async function findUserByEmail(email: string, db?: Queryable): Promise<UserRow | null> {
  const { rows } = await (db ?? { query: q }).query<UserRow>(
    `SELECT id, name, email, role::text AS role, status::text AS status, created_at FROM users WHERE lower(email) = lower($1)`,
    [email],
  )
  return rows[0] ?? null
}

export async function findUserById(id: number): Promise<UserRow | null> {
  const { rows } = await q<UserRow>(
    `SELECT id, name, email, role::text AS role, status::text AS status, created_at FROM users WHERE id = $1`,
    [id],
  )
  return rows[0] ?? null
}

export async function emailTaken(email: string): Promise<boolean> {
  return Boolean(await findUserByEmail(email))
}

export async function getPasswordHash(userId: number): Promise<string | null> {
  const { rows } = await q<{ password_hash: string }>(`SELECT password_hash FROM ich_auth_credentials WHERE user_id = $1`, [userId])
  return rows[0]?.password_hash ?? null
}

export async function setPasswordHash(userId: number, passwordHash: string, db?: Queryable) {
  await (db ?? { query: q }).query(
    `INSERT INTO ich_auth_credentials (user_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now()`,
    [userId, passwordHash],
  )
}

/** Create a CMS user server-side. Role, status and verification are always set here, never by the client. */
export async function createStaffUser(data: {
  name: string
  email: string
  mobile: string
  role: Role
}): Promise<number> {
  const { getPayloadClient } = await import('@/lib/payload')
  const payload = await getPayloadClient()
  const user = await payload.create({
    collection: 'users',
    overrideAccess: true,
    data: {
      name: data.name,
      email: data.email,
      mobile: data.mobile,
      mobileVerified: false,
      role: data.role,
      status: 'pending_mfa',
      emailVerifiedAt: new Date().toISOString(),
    },
  })
  return user.id
}

export async function updateUserFields(id: number, data: Partial<{ role: Role; status: UserStatus; email: string; emailVerifiedAt: string }>) {
  const { getPayloadClient } = await import('@/lib/payload')
  const payload = await getPayloadClient()
  await payload.update({ collection: 'users', id, data, overrideAccess: true })
}

export async function deleteUser(id: number) {
  const { getPayloadClient } = await import('@/lib/payload')
  const payload = await getPayloadClient()
  await payload.delete({ collection: 'users', id, overrideAccess: true })
}
