'use client'

import { toast, useAuth } from '@payloadcms/ui'
import { Check, Copy, Eye, EyeOff, MailCheck, Send, UserPlus, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import { api, ApiError } from '@/components/auth/api'
import { PASSWORD_RULES, passwordRulesMessage } from '@/lib/passwordRules'

/* Team & access inside Security → Users: create user (invitation), pending invitations, role and Active toggle. */

const LABELS: Record<string, string> = { owner: 'Super Admin', admin: 'Admin', editor: 'Editor', author: 'Author', seo_helper: 'SEO Helper' }
const ROLE_HINTS: Record<string, string> = {
  owner: 'Full control, including team access',
  admin: 'Publishing and site settings',
  editor: 'Write, edit and publish every post',
  author: 'Write drafts and submit them for review',
  seo_helper: 'Suggest SEO changes for editors to approve',
}
const BACK = '/admin/collections/users'

type Invite = { id: string; email: string; role: string; expires_at: string }
type Staff = { assignable: string[]; defaultRole?: string; invites: Invite[] }

const useIsOwner = () => (useAuth().user as { role?: string } | null)?.role === 'owner'

/** Runs an /auth/api action with toasts; sends the user to confirm their identity when needed. */
async function run<T>(action: string, body: Record<string, unknown>, ok: string): Promise<T | null> {
  try {
    const res = await api<T>(action, body)
    toast.success(ok)
    return res
  } catch (err) {
    if (err instanceof ApiError && err.code === 'reauth_required') {
      toast.info('Please confirm it’s you first')
      window.location.assign(`/auth/reauth?next=${encodeURIComponent(BACK)}`)
    } else toast.error(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    return null
  }
}

const card = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: 12,
  padding: 20,
  background: 'var(--theme-elevation-0)',
  marginBottom: 20,
} as const
const input = {
  width: '100%',
  height: 40,
  padding: '0 12px',
  borderRadius: 6,
  border: '1px solid var(--theme-elevation-200)',
  background: 'var(--theme-input-bg, var(--theme-elevation-0))',
  color: 'var(--theme-text)',
  fontSize: 14,
} as const

/** Above the users table: "Create user" (sends an invitation) and the pending invitations. */
export function UsersTeamPanel() {
  const isOwner = useIsOwner()
  const router = useRouter()
  const [data, setData] = useState<Staff | null>(null)
  const [open, setOpen] = useState(false)
  const [role, setRole] = useState('author')
  const [link, setLink] = useState('')

  const load = useCallback(async () => {
    try {
      const d = await api<Staff>('staff-list')
      setData((prev) => {
        if (!prev && d.defaultRole && d.assignable.includes(d.defaultRole)) setRole(d.defaultRole)
        return d
      })
    } catch {
      /* not the Super Admin */
    }
  }, [])

  useEffect(() => {
    if (isOwner) void load()
  }, [isOwner, load])

  if (!isOwner) {
    return (
      <p style={{ ...card, fontSize: 14, opacity: 0.8 }}>
        Only the Super Admin can create users, change roles or turn access on and off.
      </p>
    )
  }

  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <p style={{ margin: 0, fontSize: 14, opacity: 0.75 }}>
          Create users, choose their role, and turn access on or off. Role and access changes ask you to confirm it’s you (valid 10 minutes).
        </p>
        <button type="button" className="btn btn--style-primary btn--size-medium" style={{ margin: 0 }} onClick={() => setOpen((o) => !o)}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {open ? <X size={16} /> : <UserPlus size={16} />} {open ? 'Close' : 'Create user'}
          </span>
        </button>
      </div>

      {open ? (
        <CreateUserForm
          assignable={data?.assignable ?? []}
          defaultRole={role}
          onDone={async () => {
            await load()
            router.refresh()
          }}
          onInvite={async (inviteEmail, inviteRole) => {
            const res = await run<{ delivered: boolean; link: string }>('invite-create', { email: inviteEmail, role: inviteRole }, `Invitation sent to ${inviteEmail}`)
            if (res && !res.delivered) {
              toast.error('The email could not be sent. Share the link below privately instead.')
              setLink(res.link)
            }
            if (res) await load()
            return Boolean(res)
          }}
        />
      ) : null}
      {link ? (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(link)
            toast.success('Invitation link copied')
          }}
          style={{ ...input, height: 'auto', padding: 10, marginBottom: 20, display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', textAlign: 'left', wordBreak: 'break-all' }}
        >
          <Copy size={15} /> {link}
        </button>
      ) : null}

      {data?.invites.length ? (
        <div style={card}>
          <h4 style={{ margin: '0 0 12px' }}>Pending invitations ({data.invites.length})</h4>
          {data.invites.map((i) => (
            <div key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: '1px solid var(--theme-elevation-100)' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{i.email}</strong>
                <span style={{ opacity: 0.65, fontSize: 13 }}>
                  {' '}
                  · {LABELS[i.role]} · expires {new Date(i.expires_at).toLocaleDateString()}
                </span>
              </span>
              <button
                type="button"
                className="btn btn--style-secondary btn--size-small"
                style={{ margin: 0 }}
                onClick={async () => {
                  if (await run('invite-revoke', { id: i.id }, 'Invitation revoked')) await load()
                }}
              >
                Revoke
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

type CellProps = { cellData?: unknown; rowData?: { id?: number | string; name?: string; role?: string; status?: string } }

const badge = (bg: string, fg: string) =>
  ({ display: 'inline-block', padding: '2px 10px', borderRadius: 99, fontSize: 12, fontWeight: 600, background: bg, color: fg }) as const

/** Role column: the Super Admin can change anyone else's role right here. */
export function RoleCell({ rowData }: CellProps) {
  const { user } = useAuth()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const role = rowData?.role ?? ''
  const isOwner = (user as { role?: string } | null)?.role === 'owner'
  const isSelf = user?.id === rowData?.id
  if (!isOwner || isSelf) return <span style={badge('var(--theme-elevation-100)', 'var(--theme-text)')}>{LABELS[role] ?? role}</span>
  return (
    <select
      aria-label={`Role for ${rowData?.name}`}
      value={role}
      disabled={busy}
      onClick={(e) => e.stopPropagation()}
      onChange={async (e) => {
        const next = e.target.value
        if (!window.confirm(`Change ${rowData?.name}'s role to ${LABELS[next]}? They will be signed out.`)) return
        setBusy(true)
        if (await run('role-change', { userId: rowData?.id, role: next }, `${rowData?.name} is now ${LABELS[next]}`)) router.refresh()
        setBusy(false)
      }}
      style={{ ...input, height: 32, width: 'auto', minWidth: 130 }}
    >
      {Object.keys(LABELS).map((r) => (
        <option key={r} value={r}>
          {LABELS[r]}
        </option>
      ))}
    </select>
  )
}

/** Status column: coloured badge. */
export function StatusCell({ rowData }: CellProps) {
  const s = rowData?.status
  if (s === 'active') return <span style={badge('#dcfce7', '#166534')}>Active</span>
  if (s === 'disabled') return <span style={badge('#f5f5f4', '#57534e')}>Deactivated</span>
  return <span style={badge('#fef3c7', '#92400e')}>Setting up</span>
}

/** Action column: Active / Deactive toggle (Super Admin only, never for themself). */
export function AccessToggleCell({ rowData }: CellProps) {
  const { user } = useAuth()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const isOwner = (user as { role?: string } | null)?.role === 'owner'
  const isSelf = user?.id === rowData?.id
  const on = rowData?.status !== 'disabled'
  if (!isOwner || isSelf) return <span style={{ opacity: 0.4 }}>—</span>
  const toggle = async () => {
    if (on && !window.confirm(`Deactivate ${rowData?.name}? They are signed out at once and can't sign in until you turn access back on.`)) return
    setBusy(true)
    if (await run('user-disable', { userId: rowData?.id, disabled: on }, on ? `${rowData?.name} deactivated` : `${rowData?.name} is active again`)) router.refresh()
    setBusy(false)
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={on ? `Deactivate ${rowData?.name}` : `Activate ${rowData?.name}`}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation()
        void toggle()
      }}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'none', border: 0, padding: 0, cursor: busy ? 'wait' : 'pointer', color: 'var(--theme-text)' }}
    >
      <span
        style={{
          position: 'relative',
          width: 40,
          height: 22,
          borderRadius: 99,
          background: on ? '#16a34a' : 'var(--theme-elevation-250, #a8a29e)',
          transition: 'background .2s',
          opacity: busy ? 0.6 : 1,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: on ? 21 : 3,
            width: 16,
            height: 16,
            borderRadius: 99,
            background: '#fff',
            boxShadow: '0 1px 2px rgba(0,0,0,.3)',
            transition: 'left .2s',
          }}
        />
      </span>
      <span style={{ fontSize: 13, fontWeight: 600 }}>{on ? 'Active' : 'Deactive'}</span>
    </button>
  )
}

const COUNTRY_CODES = ['+91', '+1', '+44', '+971', '+966', '+65', '+61', '+49', '+33', '+977', '+880', '+94']

function Field({ label, children, hint, error }: { label: string; children: React.ReactNode; hint?: React.ReactNode; error?: string }) {
  return (
    <label style={{ display: 'block' }}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span style={{ display: 'block', color: 'var(--theme-error-500, #dc2626)', fontSize: 12, marginTop: 4 }}>{error}</span> : null}
      {!error && hint ? <span style={{ display: 'block', fontSize: 12, opacity: 0.65, marginTop: 4 }}>{hint}</span> : null}
    </label>
  )
}

type Errors = Partial<Record<'fullName' | 'email' | 'mobile' | 'password' | 'confirm' | 'code', string>>

/**
 * Create user: full sign-up done by the Super Admin. Details, role and a password that meets the
 * rules, then a 6-digit code emailed to the new address (ask the person for it) proves the email.
 * The account is created only after the code is confirmed; the person sets up two-step sign-in at
 * their first sign-in. "Send invitation link" is still available for people who should set their own password.
 */
function CreateUserForm({
  assignable,
  defaultRole,
  onDone,
  onInvite,
}: {
  assignable: string[]
  defaultRole: string
  onDone: () => Promise<void>
  onInvite: (email: string, role: string) => Promise<boolean>
}) {
  const [mode, setMode] = useState<'create' | 'invite'>('create')
  const [step, setStep] = useState<'details' | 'code'>('details')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [countryCode, setCountryCode] = useState('+91')
  const [mobile, setMobile] = useState('')
  const [role, setRole] = useState(defaultRole)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [code, setCode] = useState('')
  const [registrationId, setRegistrationId] = useState('')
  const [wait, setWait] = useState(0)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Errors>({})

  useEffect(() => setRole(defaultRole), [defaultRole])
  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const reset = () => {
    setStep('details')
    setFullName('')
    setEmail('')
    setMobile('')
    setPassword('')
    setConfirm('')
    setCode('')
    setRegistrationId('')
    setErrors({})
  }

  function validate(): Errors {
    const e: Errors = {}
    if (fullName.trim().length < 2) e.fullName = 'Enter their full name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = 'Enter a valid email address.'
    if (mode === 'invite') return { email: e.email }
    if (mobile.replace(/\D/g, '').length < 6) e.mobile = 'Enter their mobile number.'
    const rules = passwordRulesMessage(password)
    if (rules) e.password = rules
    else if (confirm !== password) e.confirm = 'Passwords do not match.'
    return e
  }

  async function start(ev: React.FormEvent) {
    ev.preventDefault()
    const e = Object.fromEntries(Object.entries(validate()).filter(([, v]) => v)) as Errors
    setErrors(e)
    const first = Object.values(e)[0]
    if (first) {
      toast.error(first)
      return
    }
    setBusy(true)
    if (mode === 'invite') {
      if (await onInvite(email.trim(), role)) reset()
      setBusy(false)
      return
    }
    const res = await run<{ registrationId: string; email: string; delivered: boolean; resendInSeconds?: number }>(
      'user-create-start',
      { fullName, email, countryCode, mobile, password, role },
      `We sent a 6-digit code to ${email.trim()}`,
    )
    setBusy(false)
    if (!res) return
    if (!res.delivered) toast.error('The code email could not be sent. Check the email settings and try Resend.')
    setRegistrationId(res.registrationId)
    setWait(res.resendInSeconds ?? 60)
    setStep('code')
  }

  async function verify(ev: React.FormEvent) {
    ev.preventDefault()
    if (!/^\d{6}$/.test(code)) {
      setErrors({ code: 'Enter the 6-digit code.' })
      toast.error('Enter the 6-digit code.')
      return
    }
    setBusy(true)
    const res = await run<{ email: string; role: string }>('user-create-verify', { registrationId, code }, `${fullName} can now sign in`)
    setBusy(false)
    if (res) {
      reset()
      await onDone()
    } else setCode('')
  }

  const tab = (m: 'create' | 'invite', label: string) => (
    <button
      type="button"
      onClick={() => {
        setMode(m)
        setErrors({})
      }}
      className={`btn btn--size-small ${mode === m ? 'btn--style-primary' : 'btn--style-secondary'}`}
      style={{ margin: 0 }}
      disabled={step === 'code'}
    >
      {label}
    </button>
  )

  if (step === 'code') {
    return (
      <form style={card} onSubmit={verify}>
        <h3 style={{ margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <MailCheck size={20} /> Verify {email.trim()}
        </h3>
        <p style={{ margin: '0 0 16px', fontSize: 13, opacity: 0.7 }}>
          We emailed a 6-digit code to <strong>{email.trim()}</strong>. Ask {fullName.split(' ')[0] || 'them'} for it and enter it below. It expires in 5 minutes.
        </p>
        <Field label="Verification code" error={errors.code}>
          <input
            style={{ ...input, maxWidth: 220, fontSize: 22, letterSpacing: 8, textAlign: 'center', fontFamily: 'var(--font-mono, monospace)' }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            autoFocus
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
              setErrors({})
            }}
          />
        </Field>
        <div style={{ display: 'flex', gap: 12, marginTop: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="submit" disabled={busy} className="btn btn--style-primary btn--size-medium" style={{ margin: 0 }}>
            {busy ? 'Verifying…' : 'Verify and create user'}
          </button>
          <button
            type="button"
            disabled={wait > 0 || busy}
            className="btn btn--style-secondary btn--size-medium"
            style={{ margin: 0 }}
            onClick={async () => {
              const r = await run<{ delivered: boolean; resendInSeconds?: number }>('user-create-resend', { registrationId }, `New code sent to ${email.trim()}`)
              if (r) setWait(r.resendInSeconds ?? 60)
            }}
          >
            {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
          </button>
          <button type="button" className="btn btn--style-secondary btn--size-medium" style={{ margin: 0 }} onClick={reset}>
            Start over
          </button>
        </div>
      </form>
    )
  }

  return (
    <form style={card} onSubmit={start} noValidate>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Create user</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          {tab('create', 'Create with password')}
          {tab('invite', 'Send invitation link')}
        </div>
      </div>
      <p style={{ margin: '0 0 16px', fontSize: 13, opacity: 0.7 }}>
        {mode === 'create'
          ? 'Fill in their details and a password. We email a 6-digit code to their address to verify it; the account is created once you enter that code. At their first sign-in they set up two-step sign-in (within 24 hours).'
          : 'We email them a link. They enter their own name, mobile and password, verify their email and turn on two-step sign-in. The link works once and expires in 72 hours.'}
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        {mode === 'create' ? (
          <Field label="Full name" error={errors.fullName}>
            <input style={input} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" maxLength={100} />
          </Field>
        ) : null}
        <Field label="Email address" error={errors.email}>
          <input style={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        {mode === 'create' ? (
          <Field label="Mobile number" error={errors.mobile}>
            <div style={{ display: 'flex', gap: 8 }}>
              <select style={{ ...input, width: 90 }} value={countryCode} onChange={(e) => setCountryCode(e.target.value)} aria-label="Country code">
                {COUNTRY_CODES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <input style={input} inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} autoComplete="off" />
            </div>
          </Field>
        ) : null}
        <Field label="Role">
          <select style={input} value={role} onChange={(e) => setRole(e.target.value)}>
            {assignable.map((r) => (
              <option key={r} value={r}>
                {LABELS[r]} — {ROLE_HINTS[r]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {mode === 'create' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginTop: 16 }}>
          <div>
            <Field label="Password" error={errors.password}>
              <div style={{ position: 'relative' }}>
                <input
                  style={{ ...input, paddingRight: 40 }}
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  maxLength={128}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  style={{ position: 'absolute', right: 8, top: 10, background: 'none', border: 0, cursor: 'pointer', color: 'var(--theme-text)', opacity: 0.6 }}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </Field>
            <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 4, fontSize: 12 }} aria-live="polite">
              {PASSWORD_RULES.map((r) => {
                const ok = r.test(password)
                return (
                  <li key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 6, color: ok ? '#16a34a' : 'inherit', opacity: ok ? 1 : 0.7 }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 16,
                        height: 16,
                        borderRadius: 99,
                        background: ok ? '#16a34a' : 'var(--theme-elevation-150)',
                        color: '#fff',
                        transition: 'background .2s',
                      }}
                    >
                      {ok ? <Check size={11} strokeWidth={3.5} /> : null}
                    </span>
                    {r.label}
                    {r.key === 'length' ? <span style={{ opacity: 0.7 }}>({[...password].length} typed)</span> : null}
                    <span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                      {ok ? 'done' : 'missing'}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
          <Field
            label="Confirm password"
            error={errors.confirm}
            hint={confirm ? (confirm === password ? <span style={{ color: '#16a34a' }}>✓ Passwords match</span> : 'Passwords do not match yet') : undefined}
          >
            <input style={input} type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" maxLength={128} />
          </Field>
        </div>
      ) : null}

      <button type="submit" disabled={busy} className="btn btn--style-primary btn--size-medium" style={{ marginTop: 20, marginBottom: 0 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Send size={15} /> {busy ? 'Sending…' : mode === 'create' ? 'Send verification code' : 'Send invitation'}
        </span>
      </button>
    </form>
  )
}
