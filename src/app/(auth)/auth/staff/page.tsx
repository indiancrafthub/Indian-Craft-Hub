'use client'

import { Ban, CheckCircle2, Clock3, Copy, LayoutDashboard, Mail, Send, ShieldAlert, UserPlus, Users, X } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/components/auth/api'
import { Button, cx, Panel, PanelShell, Skeleton, TextField, toastError } from '@/components/auth/ui'

type StaffUser = { id: number; name: string; email: string; role: string; status: string; mobile: string | null }
type Invite = { id: string; email: string; role: string; expires_at: string; invited_by: string | null }
type Data = { me: { id: number; role: string }; assignable: string[]; users: StaffUser[]; invites: Invite[] }

const LABELS: Record<string, string> = { owner: 'Super Admin', admin: 'Admin', editor: 'Editor', author: 'Author', seo_helper: 'SEO Helper' }
const ROLE_HINTS: Record<string, string> = {
  owner: 'Full control, including team access',
  admin: 'Publishing and site settings',
  editor: 'Write, edit and publish every post',
  author: 'Write drafts and submit them for review',
  seo_helper: 'Suggest SEO changes for editors to approve',
}
const ROLE_COLORS: Record<string, string> = {
  owner: 'bg-gradient-to-r from-orange-500 to-rose-600 text-white',
  admin: 'bg-fuchsia-100 text-fuchsia-700',
  editor: 'bg-sky-100 text-sky-700',
  author: 'bg-amber-100 text-amber-800',
  seo_helper: 'bg-emerald-100 text-emerald-700',
}
const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  pending_mfa: { label: 'Setting up', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  disabled: { label: 'Access off', cls: 'bg-stone-100 text-stone-500 ring-stone-200' },
}

export default function StaffPage() {
  const [data, setData] = useState<Data | null>(null)
  const [denied, setDenied] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('author')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await api<Data>('staff-list'))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'not_signed_in') window.location.assign('/auth/login')
      else if (err instanceof ApiError && err.code === 'forbidden') setDenied(true)
      else toastError(err)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function run<T = unknown>(key: string, action: string, body: Record<string, unknown>, ok: string): Promise<T | null> {
    setBusy(key)
    try {
      const res = await api<T>(action, body)
      toast.success(ok)
      await load()
      return res
    } catch (err) {
      if (err instanceof ApiError && err.code === 'reauth_required') {
        toast.info('Please confirm it’s you first')
        window.location.assign('/auth/reauth?next=/auth/staff')
      } else toastError(err)
      return null
    } finally {
      setBusy(null)
    }
  }

  const back = (
    <Link href="/admin" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900">
      <LayoutDashboard className="size-4" /> Dashboard
    </Link>
  )

  if (denied) {
    return (
      <PanelShell title="Team & access" actions={back}>
        <div className="flex max-w-lg items-start gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-6 text-amber-900 animate-fade-up">
          <ShieldAlert className="mt-0.5 size-6 shrink-0" />
          <p>Only the Super Admin can invite people and change access.</p>
        </div>
      </PanelShell>
    )
  }

  return (
    <PanelShell title="Team & access" subtitle="Invite people, choose what they can do, and turn access off when needed." actions={back}>
      {!data ? (
        <Skeleton />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-6">
            <Panel title="Invite someone" icon={UserPlus}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  setLink('')
                  const res = await run<{ delivered: boolean; link: string }>('invite', 'invite-create', { email, role }, `Invitation sent to ${email}`)
                  if (res) {
                    setEmail('')
                    if (!res.delivered) {
                      toast.error('The email could not be sent. Share the link below privately instead.')
                      setLink(res.link)
                    }
                  }
                }}
              >
                <TextField label="Email address" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="off" />
                <fieldset className="mb-5">
                  <legend className="mb-2 text-sm font-medium text-stone-700">Role</legend>
                  <div className="grid gap-2">
                    {data.assignable.map((r) => (
                      <label
                        key={r}
                        className={cx(
                          'flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition-all duration-300',
                          role === r ? 'border-rose-400 bg-rose-50/60 shadow-sm shadow-rose-100' : 'border-stone-200 bg-white hover:border-stone-300',
                        )}
                      >
                        <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                        <span className={cx('flex size-5 items-center justify-center rounded-full border-2 transition', role === r ? 'border-rose-500' : 'border-stone-300')}>
                          {role === r ? <span className="size-2.5 rounded-full bg-rose-500 animate-pop" /> : null}
                        </span>
                        <span className="flex-1">
                          <span className="block text-sm font-semibold text-stone-900">{LABELS[r]}</span>
                          <span className="block text-xs text-stone-500">{ROLE_HINTS[r]}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Button type="submit" pending={busy === 'invite'} icon={false} className="w-full">
                  <Send className="size-4" /> Send invitation
                </Button>
              </form>
              {link ? (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(link)
                    toast.success('Invitation link copied')
                  }}
                  className="mt-4 flex w-full items-center gap-2 rounded-2xl bg-stone-100 p-3 text-left text-xs text-stone-700 animate-fade-in"
                >
                  <Copy className="size-4 shrink-0" />
                  <span className="break-all">{link}</span>
                </button>
              ) : null}
              <p className="mt-4 text-xs text-stone-500">Invitations expire after 72 hours and work once, only for that email address.</p>
            </Panel>

            {data.invites.length ? (
              <Panel title="Pending invitations" icon={Clock3} delay={80}>
                <ul className="space-y-2">
                  {data.invites.map((i) => (
                    <li key={i.id} className="flex items-center gap-3 rounded-2xl border border-stone-100 bg-stone-50/60 p-3 animate-fade-in">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-stone-900">{i.email}</div>
                        <div className="text-xs text-stone-500">
                          {LABELS[i.role]} · expires {new Date(i.expires_at).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Revoke invitation for ${i.email}`}
                        onClick={() => run(`rev-${i.id}`, 'invite-revoke', { id: i.id }, 'Invitation revoked')}
                        className="flex size-9 items-center justify-center rounded-xl text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
          </div>

          <Panel title={`People (${data.users.length})`} icon={Users} delay={40}>
            <p className="-mt-2 mb-4 text-xs text-stone-500">Changing a role or turning access off asks you to confirm it’s you (valid 10 minutes).</p>
            <ul className="space-y-3">
              {data.users.map((u, idx) => {
                const isMe = u.id === data.me.id
                const st = STATUS[u.status] ?? STATUS.active
                return (
                  <li
                    key={u.id}
                    className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-100 bg-white p-4 shadow-sm transition hover:shadow-md animate-fade-up"
                    style={{ animationDelay: `${idx * 50}ms` }}
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-stone-100 to-stone-200 text-base font-bold text-stone-700">
                      {u.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-medium text-stone-900">
                        <span className="truncate">{u.name}</span>
                        {isMe ? <span className="text-xs font-normal text-stone-400">(you)</span> : null}
                      </div>
                      <div className="truncate text-sm text-stone-500">{u.email}</div>
                      <span className={cx('mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', st.cls)}>
                        {u.status === 'active' ? <CheckCircle2 className="size-3" /> : u.status === 'disabled' ? <Ban className="size-3" /> : <Clock3 className="size-3" />}
                        {st.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {!isMe ? (
                        <select
                          aria-label={`Role for ${u.name}`}
                          value={u.role}
                          disabled={busy !== null}
                          onChange={(e) => run(`role-${u.id}`, 'role-change', { userId: u.id, role: e.target.value }, `${u.name} is now ${LABELS[e.target.value]}`)}
                          className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 outline-none transition hover:border-stone-300 focus:border-rose-400 focus:ring-4 focus:ring-rose-100"
                        >
                          {data.assignable.map((r) => (
                            <option key={r} value={r}>
                              {LABELS[r]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className={cx('rounded-full px-3 py-1 text-xs font-semibold', ROLE_COLORS[u.role])}>{LABELS[u.role]}</span>
                      )}
                      {!isMe ? (
                        <button
                          type="button"
                          onClick={() =>
                            run(`dis-${u.id}`, 'user-disable', { userId: u.id, disabled: u.status !== 'disabled' }, u.status === 'disabled' ? `Access turned on for ${u.name}` : `Access turned off for ${u.name}`)
                          }
                          className={cx(
                            'h-10 rounded-xl px-3 text-sm font-semibold transition active:scale-95',
                            u.status === 'disabled' ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-rose-50 text-rose-600 hover:bg-rose-100',
                          )}
                        >
                          {u.status === 'disabled' ? 'Turn on' : 'Turn off'}
                        </button>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          </Panel>
        </div>
      )}
    </PanelShell>
  )
}
