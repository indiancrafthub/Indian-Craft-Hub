'use client'

import { startRegistration } from '@simplewebauthn/browser'
import { ArrowLeft, ChevronRight, Fingerprint, KeyRound, ShieldCheck, Smartphone, Tag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/components/auth/api'
import { RecoveryCodes } from '@/components/auth/RecoveryCodes'
import { AuthShell, Button, OtpInput, Skeleton, SuccessCheck, TextField, TextLink, toastError } from '@/components/auth/ui'

type Me = { signedIn: boolean; stage?: string; user?: { status: string; name: string } }
type Done = { next: string; recoveryCodes?: string[] }
const STEPS = ['Account', 'Verify email', 'Secure', 'Done']

function MethodCard({ icon: Icon, title, text, badge, onClick, delay }: { icon: typeof Fingerprint; title: string; text: string; badge?: string; onClick: () => void; delay: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-4 rounded-2xl border border-stone-200 bg-white/80 p-5 text-left shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-lg hover:shadow-rose-100 animate-fade-up"
      style={{ animationDelay: `${delay}ms` }}
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-50 to-rose-100 text-rose-600 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3">
        <Icon className="size-6" />
      </span>
      <span className="flex-1">
        <span className="flex items-center gap-2 font-semibold text-stone-900">
          {title}
          {badge ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{badge}</span> : null}
        </span>
        <span className="mt-0.5 block text-sm text-stone-500">{text}</span>
      </span>
      <ChevronRight className="size-5 text-stone-300 transition-all duration-300 group-hover:translate-x-1 group-hover:text-rose-500" />
    </button>
  )
}

export default function MfaSetupPage() {
  const [me, setMe] = useState<Me | null>(null)
  const [mode, setMode] = useState<'choose' | 'totp' | 'passkey'>('choose')
  const [totp, setTotp] = useState<{ qrSvg: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState(false)
  const [keyName, setKeyName] = useState('')
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState<Done | null>(null)

  useEffect(() => {
    api<Me>('me').then(setMe).catch(() => setMe({ signedIn: false }))
  }, [])

  function handle(err: unknown) {
    if (err instanceof ApiError && err.code === 'reauth_required') {
      window.location.assign('/auth/reauth?next=/auth/mfa/setup')
      return
    }
    if (err instanceof ApiError && err.code === 'not_signed_in') {
      toast.error('Your session ended. Please sign in again.')
      window.location.assign('/auth/login')
      return
    }
    toastError(err)
  }

  async function chooseTotp() {
    setPending(true)
    try {
      setTotp(await api<{ qrSvg: string; secret: string }>('totp-start'))
      setMode('totp')
    } catch (err) {
      handle(err)
    } finally {
      setPending(false)
    }
  }

  async function confirmTotp(value = code) {
    if (!/^\d{6}$/.test(value)) {
      setCodeError(true)
      toast.error('Enter the 6-digit code from your app.')
      return
    }
    setPending(true)
    try {
      finish(await api<Done>('totp-confirm', { code: value }))
    } catch (err) {
      setCodeError(true)
      setCode('')
      handle(err)
      setPending(false)
    }
  }

  async function addPasskey(e: React.FormEvent) {
    e.preventDefault()
    setPending(true)
    try {
      const optionsJSON = await api('passkey-register-options')
      const response = await startRegistration({ optionsJSON })
      finish(await api<Done>('passkey-register-verify', { response, name: keyName || 'Passkey' }))
    } catch (err) {
      handle(err)
      setPending(false)
    }
  }

  function finish(result: Done) {
    toast.success('Two-step sign-in is on')
    if (result.recoveryCodes?.length) setDone(result)
    else window.location.assign(result.next)
  }

  if (me && !me.signedIn) {
    return (
      <AuthShell icon={ShieldCheck} title="Please sign in" subtitle="Your session has ended. Sign in to continue setting up your account." footer={<TextLink href="/auth/login">Go to sign in</TextLink>}>
        {null}
      </AuthShell>
    )
  }

  if (done?.recoveryCodes) {
    return (
      <AuthShell title="You’re all set!" subtitle="Your account is protected. One last thing: keep your recovery codes safe." steps={STEPS} step={3}>
        <SuccessCheck />
        <RecoveryCodes codes={done.recoveryCodes} next={done.next} nextLabel="Open dashboard" />
      </AuthShell>
    )
  }

  const isNew = me?.user?.status === 'pending_mfa'

  return (
    <AuthShell
      icon={ShieldCheck}
      title={isNew ? 'Secure your account' : 'Add a sign-in method'}
      subtitle={isNew ? 'Choose how you’ll confirm it’s you each time you sign in.' : 'Setting up a new authenticator app replaces the old one.'}
      steps={isNew ? STEPS : undefined}
      step={2}
    >
      {!me ? <Skeleton /> : null}

      {me && mode === 'choose' ? (
        <div className="space-y-3">
          <MethodCard icon={Fingerprint} title="Passkey" badge="Recommended" text="Use your fingerprint, face or a security key." onClick={() => setMode('passkey')} delay={0} />
          <MethodCard icon={Smartphone} title="Authenticator app" text="Google Authenticator, Microsoft Authenticator, 1Password…" onClick={chooseTotp} delay={90} />
          {pending ? <p className="pt-2 text-center text-sm text-stone-500 animate-fade-in">Preparing…</p> : null}
        </div>
      ) : null}

      {mode === 'totp' && totp ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void confirmTotp()
          }}
          className="animate-fade-up"
        >
          <div className="mb-5 flex flex-col items-center rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="mb-3 text-center text-sm text-stone-600">Scan with your authenticator app</p>
            {/* SVG generated on our server by the qrcode library from the otpauth:// URI. */}
            <div className="w-48 rounded-2xl bg-white p-2 ring-1 ring-stone-100 animate-pop [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: totp.qrSvg }} />
            <details className="mt-3 w-full text-sm">
              <summary className="flex cursor-pointer items-center justify-center gap-1.5 text-stone-500 hover:text-stone-800">
                <KeyRound className="size-4" /> Can’t scan? Enter a key instead
              </summary>
              <code className="mt-2 block break-all rounded-xl bg-stone-100 p-3 text-center font-mono text-xs tracking-wider">{totp.secret}</code>
            </details>
          </div>
          <p className="mb-3 text-sm font-medium text-stone-700">Enter the 6-digit code shown in the app</p>
          <OtpInput value={code} onChange={(v) => { setCode(v); setCodeError(false) }} onComplete={(c) => void confirmTotp(c)} error={codeError} label="Authenticator code" />
          <div className="flex gap-3">
            <Button type="button" variant="secondary" onClick={() => setMode('choose')} aria-label="Back">
              <ArrowLeft className="size-4" />
            </Button>
            <Button type="submit" pending={pending} className="flex-1">
              Verify & turn on
            </Button>
          </div>
        </form>
      ) : null}

      {mode === 'passkey' ? (
        <form onSubmit={addPasskey} className="animate-fade-up">
          <div className="mb-6 flex justify-center">
            <span className="relative flex size-24 items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-rose-300/40 animate-ring" />
              <span className="relative flex size-24 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-xl shadow-rose-500/30">
                <Fingerprint className="size-12" />
              </span>
            </span>
          </div>
          <TextField label="Name this passkey (optional)" icon={Tag} value={keyName} onChange={setKeyName} maxLength={60} hint="For example “Work laptop” or “YubiKey”." />
          <div className="flex gap-3">
            <Button type="button" variant="secondary" onClick={() => setMode('choose')} aria-label="Back">
              <ArrowLeft className="size-4" />
            </Button>
            <Button type="submit" pending={pending} className="flex-1">
              Create passkey
            </Button>
          </div>
        </form>
      ) : null}
    </AuthShell>
  )
}
