'use client'

import { useCallback, useEffect, useState } from 'react'

import { api, ApiError } from '@/components/auth/api'
import { Alert, Button, Field, inputClass } from '@/components/auth/ui'

type StaffUser = { id: number; name: string; email: string; role: string; status: string; mobile: string | null }
type Invite = { id: string; email: string; role: string; expires_at: string; invited_by: string | null }
type Data = { me: { id: number; role: string }; assignable: string[]; users: StaffUser[]; invites: Invite[] }

const LABELS: Record<string, string> = { owner: 'Owner', admin: 'Admin', editor: 'Editor', author: 'Author', seo_helper: 'SEO Helper' }

export default function StaffPage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('author')
  const [link, setLink] = useState('')

  const load = useCallback(async () => {
    try {
      setData(await api<Data>('staff-list'))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'not_signed_in') window.location.assign('/auth/login')
      else setError(err instanceof ApiError ? err.message : 'Something went wrong.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function run(action: string, body: Record<string, unknown>, ok: string) {
    setError('')
    setInfo('')
    try {
      const res = await api(action, body)
      setInfo(ok)
      await load()
      return res
    } catch (err) {
      if (err instanceof ApiError && err.code === 'reauth_required') window.location.assign('/auth/reauth?next=/auth/staff')
      else setError(err instanceof ApiError ? err.message : 'Something went wrong.')
      return null
    }
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-3xl">
        <Alert>{error}</Alert>
        {!error ? <p className="text-stone-600">Loading…</p> : null}
      </div>
    )
  }

  const box = 'mb-6 rounded-2xl border border-stone-200 bg-white p-6'
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-serif text-3xl text-stone-900">Staff &amp; invitations</h1>
        <a href="/admin" className="text-sm text-orange-800 hover:underline">
          ← Dashboard
        </a>
      </div>
      <Alert>{error}</Alert>
      <Alert kind="success">{info}</Alert>

      <section className={box}>
        <h2 className="mb-3 text-lg font-semibold">Invite someone</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setLink('')
            const res = await run('invite-create', { email, role }, `Invitation sent to ${email}.`)
            if (res) {
              setEmail('')
              if (!res.delivered) {
                setError('The email could not be sent. Share the link below with them privately instead.')
                setLink(res.link)
              }
            }
          }}
          className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end"
        >
          <Field label="Email" htmlFor="inviteEmail">
            <input id="inviteEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={inputClass} />
          </Field>
          <Field label="Role" htmlFor="inviteRole">
            <select id="inviteRole" value={role} onChange={(e) => setRole(e.target.value)} className={inputClass}>
              {data.assignable.map((r) => (
                <option key={r} value={r}>
                  {LABELS[r]}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" className="mb-4">
            Send invite
          </Button>
        </form>
        {link ? <code className="block break-all rounded bg-stone-100 p-2 text-xs">{link}</code> : null}
        <p className="text-xs text-stone-500">Invitations expire after 72 hours and work once, only for that email address.</p>
      </section>

      {data.invites.length ? (
        <section className={box}>
          <h2 className="mb-3 text-lg font-semibold">Open invitations</h2>
          <ul className="divide-y divide-stone-100 text-sm">
            {data.invites.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  {i.email} · {LABELS[i.role]} · expires {new Date(i.expires_at).toLocaleString()}
                </span>
                {data.assignable.includes(i.role) ? (
                  <Button type="button" variant="secondary" onClick={() => run('invite-revoke', { id: i.id }, 'Invitation revoked.')}>
                    Revoke
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={box}>
        <h2 className="mb-1 text-lg font-semibold">People</h2>
        <p className="mb-3 text-xs text-stone-500">Role changes and disabling need you to have confirmed your identity in the last 10 minutes.</p>
        <ul className="divide-y divide-stone-100 text-sm">
          {data.users.map((u) => {
            const manageable = data.assignable.includes(u.role)
            return (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <div className="font-medium">
                    {u.name} {u.id === data.me.id ? <span className="text-stone-500">(you)</span> : null}
                  </div>
                  <div className="text-stone-600">
                    {u.email} · {u.status.replace('_', ' ')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {manageable ? (
                    <select
                      aria-label={`Role for ${u.name}`}
                      value={u.role}
                      onChange={(e) => run('role-change', { userId: u.id, role: e.target.value }, `${u.name} is now ${LABELS[e.target.value]}.`)}
                      className="rounded-lg border border-stone-300 px-2 py-1"
                    >
                      {data.assignable.map((r) => (
                        <option key={r} value={r}>
                          {LABELS[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="rounded bg-stone-100 px-2 py-1">{LABELS[u.role]}</span>
                  )}
                  {manageable && u.id !== data.me.id ? (
                    <Button
                      type="button"
                      variant={u.status === 'disabled' ? 'secondary' : 'danger'}
                      onClick={() =>
                        run('user-disable', { userId: u.id, disabled: u.status !== 'disabled' }, u.status === 'disabled' ? 'Account re-enabled.' : 'Account disabled and signed out.')
                      }
                    >
                      {u.status === 'disabled' ? 'Enable' : 'Disable'}
                    </Button>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
