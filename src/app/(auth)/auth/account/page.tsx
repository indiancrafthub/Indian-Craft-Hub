'use client'

import { Fingerprint, KeySquare, LayoutDashboard, LogOut, Mail, MonitorSmartphone, ShieldCheck, Smartphone, Trash2, UserRound } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/components/auth/api'
import { RecoveryCodes } from '@/components/auth/RecoveryCodes'
import { Button, cx, OtpInput, Panel, PanelShell, Skeleton, TextField, toastError } from '@/components/auth/ui'

type Passkey = { id: string; name: string; createdAt: string; lastUsedAt: string | null }
type Me = {
  signedIn: boolean
  stage?: string
  reauthRecent?: boolean
  user?: { name: string; email: string; role: string; status: string }
  mfa?: { totp: boolean; passkeys: Passkey[]; recoveryCodesLeft: number }
}

const ROLE_LABELS: Record<string, string> = { owner: 'Super Admin', admin: 'Admin', editor: 'Editor', author: 'Author', seo_helper: 'SEO Helper' }
const reauth = () => window.location.assign('/auth/reauth?next=/auth/account')

function Row({ icon: Icon, title, text, children }: { icon: typeof Mail; title: string; text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-stone-100 bg-stone-50/60 p-4 transition hover:border-stone-200 hover:bg-white">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-stone-600 shadow-sm ring-1 ring-stone-100">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-medium text-stone-900">{title}</div>
        <div className="truncate text-sm text-stone-500">{text}</div>
      </div>
      {children}
    </div>
  )
}

export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [newEmail, setNewEmail] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [emailStep, setEmailStep] = useState<'idle' | 'code'>('idle')
  const [busy, setBusy] = useState<string | null>(null)

  const load = () =>
    api<Me>('me')
      .then((m) => {
        if (!m.signedIn || m.stage !== 'full') window.location.assign('/auth/login')
        else setMe(m)
      })
      .catch(() => window.location.assign('/auth/login'))

  useEffect(() => {
    void load()
  }, [])

  async function run<T = unknown>(action: string, body: Record<string, unknown> = {}, ok?: string): Promise<T | null> {
    setBusy(action)
    try {
      const res = await api<T>(action, body)
      if (ok) toast.success(ok)
      await load()
      return res
    } catch (err) {
      if (err instanceof ApiError && err.code === 'reauth_required') {
        toast.info('Please confirm it’s you first')
        reauth()
      } else toastError(err)
      return null
    } finally {
      setBusy(null)
    }
  }

  const signOut = (
    <Link href="/auth/logout" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900">
      <LogOut className="size-4" /> Sign out
    </Link>
  )

  if (codes) {
    return (
      <PanelShell title="New recovery codes" subtitle="Your previous codes no longer work." actions={signOut}>
        <div className="max-w-lg">
          <Panel title="Recovery codes" icon={KeySquare}>
            <RecoveryCodes codes={codes} next="/auth/account" nextLabel="Done" />
          </Panel>
        </div>
      </PanelShell>
    )
  }

  return (
    <PanelShell title="Account security" subtitle="Manage how you sign in and keep your account safe." actions={signOut}>
      {!me?.user || !me.mfa ? (
        <Skeleton />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
          <div className="space-y-6">
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-stone-900 to-rose-950 p-7 text-white shadow-xl animate-fade-up">
              <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-rose-500/30 blur-3xl animate-blob" />
              <span className="relative flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 text-xl font-bold shadow-lg">
                {me.user.name.slice(0, 1).toUpperCase()}
              </span>
              <h2 className="relative mt-4 text-xl font-semibold">{me.user.name}</h2>
              <p className="relative text-sm text-white/60">{me.user.email}</p>
              <span className="relative mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold ring-1 ring-white/20">
                <ShieldCheck className="size-3.5 text-emerald-300" /> {ROLE_LABELS[me.user.role] ?? me.user.role}
              </span>
              <Link href="/admin" className="relative mt-6 flex items-center gap-2 text-sm font-semibold text-orange-200 transition hover:text-white">
                <LayoutDashboard className="size-4" /> Open dashboard
              </Link>
            </section>

            <div
              className={cx(
                'flex items-start gap-3 rounded-2xl border p-4 text-sm animate-fade-up',
                me.reauthRecent ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900',
              )}
              style={{ animationDelay: '80ms' }}
            >
              <ShieldCheck className="mt-0.5 size-5 shrink-0" />
              {me.reauthRecent ? (
                <span>Identity confirmed. You can make security changes for a few minutes.</span>
              ) : (
                <span>
                  Security changes need you to confirm it’s you.{' '}
                  <button className="font-semibold underline underline-offset-2" onClick={reauth}>
                    Confirm now
                  </button>
                </span>
              )}
            </div>

            <Panel title="Sessions" icon={MonitorSmartphone} delay={160}>
              <p className="mb-4 text-sm text-stone-500">Signed in somewhere you don’t recognise? End every session, including this one.</p>
              <Button
                type="button"
                variant="danger"
                pending={busy === 'logout-everywhere'}
                className="w-full"
                onClick={async () => {
                  if (await run('logout-everywhere', {}, 'Signed out everywhere')) window.location.assign('/auth/login')
                }}
              >
                <LogOut className="size-4" /> Sign out everywhere
              </Button>
            </Panel>
          </div>

          <div className="space-y-6">
            <Panel title="Two-step verification" icon={ShieldCheck} delay={60}>
              <div className="space-y-3">
                <Row icon={Smartphone} title="Authenticator app" text={me.mfa.totp ? 'On' : 'Not set up'}>
                  <span className={cx('rounded-full px-2.5 py-1 text-xs font-semibold', me.mfa.totp ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-100 text-stone-500')}>
                    {me.mfa.totp ? 'Active' : 'Off'}
                  </span>
                </Row>
                {me.mfa.passkeys.map((p) => (
                  <Row key={p.id} icon={Fingerprint} title={p.name} text={`Passkey · added ${new Date(p.createdAt).toLocaleDateString()}`}>
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => run('passkey-remove', { id: p.id }, 'Passkey removed')}
                      className="flex size-9 items-center justify-center rounded-xl text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </Row>
                ))}
                <Row icon={KeySquare} title="Recovery codes" text={`${me.mfa.recoveryCodesLeft} unused`} />
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <Button type="button" variant="secondary" onClick={() => (me.reauthRecent ? window.location.assign('/auth/mfa/setup') : reauth())}>
                  <Fingerprint className="size-4" /> {me.mfa.totp ? 'Replace or add' : 'Add method'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  pending={busy === 'recovery-regenerate'}
                  onClick={async () => {
                    const res = await run<{ recoveryCodes: string[] }>('recovery-regenerate', {}, 'New recovery codes created')
                    if (res?.recoveryCodes) setCodes(res.recoveryCodes)
                  }}
                >
                  <KeySquare className="size-4" /> New recovery codes
                </Button>
              </div>
            </Panel>

            <Panel title="Email address" icon={Mail} delay={120}>
              {emailStep === 'idle' ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (await run('email-change-start', { email: newEmail }, `We sent a code to ${newEmail}`)) setEmailStep('code')
                  }}
                >
                  <TextField label="New email address" icon={UserRound} type="email" value={newEmail} onChange={setNewEmail} autoComplete="email" />
                  <Button type="submit" pending={busy === 'email-change-start'} className="w-full">
                    Send verification code
                  </Button>
                </form>
              ) : (
                <form
                  className="animate-fade-up"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (await run('email-change-confirm', { email: newEmail, code: emailCode }, 'Email updated')) {
                      setEmailStep('idle')
                      setEmailCode('')
                      setNewEmail('')
                    }
                  }}
                >
                  <p className="mb-3 text-sm text-stone-600">
                    Enter the code sent to <strong>{newEmail}</strong>
                  </p>
                  <OtpInput value={emailCode} onChange={setEmailCode} />
                  <div className="grid grid-cols-2 gap-3">
                    <Button type="button" variant="secondary" onClick={() => setEmailStep('idle')}>
                      Cancel
                    </Button>
                    <Button type="submit" pending={busy === 'email-change-confirm'}>
                      Confirm
                    </Button>
                  </div>
                </form>
              )}
            </Panel>
          </div>
        </div>
      )}
    </PanelShell>
  )
}
