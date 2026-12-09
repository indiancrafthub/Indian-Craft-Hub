'use client'

import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Flower2,
  Loader2,
  type LucideIcon,
  MailCheck,
  ShieldCheck,
  Users,
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Credit } from '@/components/Credit'
import { missingPasswordRules, PASSWORD_RULES } from '@/lib/passwordRules'

import { ApiError } from './api'
import { useBrand } from './brand'

/* ------------------------------------------------------------------ feedback */

/** Show any error as a toast. Returns the ApiError (if any) so callers can react to its code. */
export function toastError(err: unknown, fallback = 'Something went wrong. Please try again.') {
  const message = err instanceof ApiError ? err.message : err instanceof Error && err.name === 'NotAllowedError' ? 'The passkey request was cancelled.' : fallback
  toast.error(message)
  return err instanceof ApiError ? err : null
}

export const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

/* ------------------------------------------------------------------ layout */

/** The uploaded logo at its own shape (wide logos stay wide), shown as-is: no card, shadow or padding. */
function BrandLogo({ size = 'md', className = '' }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const { name, logoUrl, logoHeight } = useBrand()
  if (!logoUrl) return null
  // The main sign-in logo uses the height chosen in Site Settings; small header logos stay compact.
  const custom = size === 'md' && logoHeight ? logoHeight : null
  const h = custom ? '' : size === 'lg' ? 'h-14' : size === 'sm' ? 'h-8' : 'h-11'
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt={name || 'Logo'} style={custom ? { height: custom } : undefined} className={cx(h, 'block w-auto max-w-[min(100%,320px)] object-contain', className)} />
  )
}

function BrandMark({ className = '' }: { className?: string }) {
  return (
    <span className={cx('inline-flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 via-rose-500 to-fuchsia-600 text-white shadow-lg shadow-rose-500/30', className)}>
      <Flower2 className="size-5" strokeWidth={2.2} />
    </span>
  )
}

const FEATURES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: MailCheck, title: 'Verified email', text: 'Every account confirms its email with a one-time code.' },
  { icon: ShieldCheck, title: 'Two-step sign-in', text: 'Passkeys or an authenticator app protect the dashboard.' },
  { icon: Users, title: 'Invite-only team', text: 'Only the Super Admin can give someone access.' },
]

/** Split screen: animated brand panel on the left (large screens), form on the right. */
export function AuthShell({
  title,
  subtitle,
  children,
  steps,
  step,
  footer,
}: {
  title: string
  subtitle?: React.ReactNode
  children: React.ReactNode
  steps?: string[]
  step?: number
  footer?: React.ReactNode
  icon?: LucideIcon
}) {
  const brand = useBrand()
  return (
    <div className="grid min-h-screen lg:h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:overflow-hidden">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-stone-950 p-12 text-white lg:flex lg:h-screen lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -left-24 -top-24 size-[28rem] rounded-full bg-orange-500/40 blur-3xl animate-blob" />
        <div className="pointer-events-none absolute -bottom-32 right-[-6rem] size-[30rem] rounded-full bg-fuchsia-600/35 blur-3xl animate-blob-slow" />
        <div className="pointer-events-none absolute left-1/3 top-1/2 size-72 rounded-full bg-rose-500/30 blur-3xl animate-blob" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '28px 28px' }}
        />

        <span />

        <div className="relative max-w-md">
          <h2 className="text-4xl font-bold leading-tight tracking-tight animate-fade-up">
            {brand.tagline ? (
              <span className="bg-gradient-to-r from-orange-200 via-rose-200 to-fuchsia-200 bg-clip-text text-transparent">{brand.tagline}</span>
            ) : (
              <>
                Your stories, your team,{' '}
                <span className="bg-gradient-to-r from-orange-300 via-rose-300 to-fuchsia-300 bg-clip-text text-transparent">one secure place.</span>
              </>
            )}
          </h2>
          <ul className="mt-10 space-y-5">
            {FEATURES.map((f, i) => (
              <li key={f.title} className="flex gap-4 animate-fade-up" style={{ animationDelay: `${150 + i * 120}ms` }}>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
                  <f.icon className="size-5 text-orange-200" />
                </span>
                <span>
                  <span className="block font-semibold">{f.title}</span>
                  <span className="block text-sm text-white/65">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <Credit className="relative text-xs text-white/45" linkClassName="font-medium text-white/70 transition hover:text-white" />
      </aside>

      {/* Form side */}
      <main className="relative flex overflow-x-hidden px-5 py-10 sm:px-10 lg:h-screen lg:overflow-y-auto lg:overscroll-contain">
        <div className="pointer-events-none absolute -right-32 -top-32 size-96 rounded-full bg-orange-200/40 blur-3xl lg:hidden" />
        <div className="relative m-auto w-full max-w-[440px]">
          {brand.logoUrl ? (
            <Link href="/" className="mb-6 flex justify-center animate-fade-in" aria-label={brand.name || 'Home'}>
              <BrandLogo />
            </Link>
          ) : (
            <Link href="/" className="mb-8 flex items-center gap-3 lg:hidden">
              <BrandMark />
              {brand.name ? <span className="text-lg font-semibold tracking-tight text-stone-900">{brand.name}</span> : null}
            </Link>
          )}

          {steps && step !== undefined ? <Stepper steps={steps} current={step} /> : null}

          <div className="animate-fade-up">
            <h1 className="text-3xl font-bold tracking-tight text-stone-900">{title}</h1>
            {subtitle ? <div className="mt-2 text-[15px] leading-relaxed text-stone-500">{subtitle}</div> : null}
          </div>

          <div className="mt-8 animate-fade-up" style={{ animationDelay: '90ms' }}>
            {children}
          </div>

          {footer ? <div className="mt-8 text-center text-sm text-stone-500 animate-fade-in" style={{ animationDelay: '250ms' }}>{footer}</div> : null}
        </div>
      </main>
    </div>
  )
}

/** Wider layout for the account and team pages. */
export function PanelShell({ title, subtitle, children, actions }: { title: string; subtitle?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  const brand = useBrand()
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute -left-40 -top-40 size-[32rem] rounded-full bg-orange-200/40 blur-3xl animate-blob" />
      <div className="pointer-events-none absolute -right-40 top-40 size-[30rem] rounded-full bg-fuchsia-200/40 blur-3xl animate-blob-slow" />
      <header className="relative border-b border-stone-200/70 bg-white/60 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Link href="/admin" className="flex items-center gap-3">
            {brand.logoUrl ? (
              <BrandLogo size="sm" />
            ) : (
              <>
                <BrandMark className="size-9" />
                {brand.name ? <span className="font-semibold tracking-tight text-stone-900">{brand.name}</span> : null}
              </>
            )}
          </Link>
          {actions}
        </div>
      </header>
      <main className="relative mx-auto max-w-5xl px-5 py-10">
        <div className="mb-8 animate-fade-up">
          <h1 className="text-3xl font-bold tracking-tight text-stone-900">{title}</h1>
          {subtitle ? <p className="mt-2 text-stone-500">{subtitle}</p> : null}
        </div>
        {children}
      </main>
    </div>
  )
}

export function Panel({ title, icon: Icon, children, delay = 0, className = '' }: { title: string; icon: LucideIcon; children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <section
      className={cx('rounded-3xl border border-stone-200/80 bg-white/80 p-6 shadow-sm shadow-stone-200/50 backdrop-blur-xl transition-shadow hover:shadow-md animate-fade-up sm:p-7', className)}
      style={{ animationDelay: `${delay}ms` }}
    >
      <h2 className="mb-5 flex items-center gap-3 text-lg font-semibold text-stone-900">
        <span className="flex size-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 ring-1 ring-orange-100">
          <Icon className="size-[18px]" />
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-10 flex items-center gap-2 animate-fade-in" aria-label="Progress">
      {steps.map((label, i) => {
        const done = i < current
        const active = i === current
        return (
          <li key={label} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
            <span
              className={cx(
                'relative flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all duration-500',
                done && 'bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-md shadow-rose-500/30',
                active && 'bg-white text-rose-600 ring-2 ring-rose-500',
                !done && !active && 'bg-stone-100 text-stone-400',
              )}
            >
              {active ? <span className="absolute inset-0 rounded-full ring-2 ring-rose-400 animate-ring" /> : null}
              {done ? <Check className="size-4 animate-pop" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cx('hidden text-xs font-medium sm:block', active ? 'text-stone-900' : 'text-stone-400')}>{label}</span>
            {i < steps.length - 1 ? (
              <span className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-stone-200">
                <span className={cx('absolute inset-0 origin-left rounded-full bg-gradient-to-r from-orange-500 to-rose-500 transition-transform duration-700', done ? 'scale-x-100' : 'scale-x-0')} />
              </span>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

/* ------------------------------------------------------------------ inputs */

type FieldProps = {
  label: string
  icon: LucideIcon
  value: string
  onChange: (v: string) => void
  error?: string
  hint?: React.ReactNode
  trailing?: React.ReactNode
  className?: string
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'placeholder'>

/** Floating-label input with a leading icon, glowing focus ring, animated underline and shake on error. */
export function TextField({ label, icon: Icon, value, onChange, error, hint, trailing, className = '', id, ...rest }: FieldProps) {
  const auto = useId()
  const inputId = id ?? auto
  const [shakeKey, setShakeKey] = useState(0)
  useEffect(() => {
    if (error) setShakeKey((k) => k + 1)
  }, [error])

  return (
    <div className={cx('mb-4', className)}>
      <div key={shakeKey} className={cx('group relative', error && shakeKey ? 'animate-shake' : '')}>
        <Icon
          className={cx(
            'pointer-events-none absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 transition-all duration-300 group-focus-within:scale-110',
            error ? 'text-rose-500' : 'text-stone-400 group-focus-within:text-orange-600',
          )}
        />
        <input
          id={inputId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder=" "
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${inputId}-err` : undefined}
          className={cx(
            'peer h-[58px] w-full rounded-2xl border bg-white/80 pb-1.5 pl-12 pt-5 text-[15px] text-stone-900 shadow-sm outline-none transition-all duration-300',
            'hover:border-stone-300 focus:bg-white disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500',
            trailing ? 'pr-12' : 'pr-4',
            error
              ? 'border-rose-300 focus:border-rose-500 focus:shadow-[0_0_0_4px_rgba(244,63,94,0.12)]'
              : 'border-stone-200 focus:border-orange-500 focus:shadow-[0_0_0_4px_rgba(249,115,22,0.13)]',
          )}
          {...rest}
        />
        <label
          htmlFor={inputId}
          className={cx(
            'pointer-events-none absolute left-12 top-1/2 -translate-y-1/2 text-[15px] text-stone-500 transition-all duration-200',
            'peer-focus:top-[17px] peer-focus:text-[11px] peer-focus:font-semibold peer-focus:uppercase peer-focus:tracking-wider',
            'peer-[:not(:placeholder-shown)]:top-[17px] peer-[:not(:placeholder-shown)]:text-[11px] peer-[:not(:placeholder-shown)]:font-semibold peer-[:not(:placeholder-shown)]:uppercase peer-[:not(:placeholder-shown)]:tracking-wider',
            error ? 'peer-focus:text-rose-600' : 'peer-focus:text-orange-600',
          )}
        >
          {label}
        </label>
        <span
          className={cx(
            'pointer-events-none absolute inset-x-5 bottom-0 h-[2px] origin-center scale-x-0 rounded-full transition-transform duration-500 peer-focus:scale-x-100',
            error ? 'bg-rose-500' : 'bg-gradient-to-r from-orange-500 via-rose-500 to-fuchsia-500',
          )}
        />
        {trailing ? <div className="absolute right-2 top-1/2 -translate-y-1/2">{trailing}</div> : null}
      </div>
      {error ? (
        <p id={`${inputId}-err`} className="mt-1.5 flex items-center gap-1.5 pl-1 text-[13px] font-medium text-rose-600 animate-fade-in">
          <AlertCircle className="size-3.5" /> {error}
        </p>
      ) : hint ? (
        <div className="mt-1.5 pl-1 text-xs text-stone-500">{hint}</div>
      ) : null}
    </div>
  )
}

function EyeToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={show ? 'Hide password' : 'Show password'}
      className="flex size-9 items-center justify-center rounded-xl text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 active:scale-90"
    >
      {show ? <EyeOff className="size-[18px] animate-pop" /> : <Eye className="size-[18px] animate-pop" />}
    </button>
  )
}

function strength(pw: string) {
  const len = [...pw].length
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length
  const words = pw.trim().split(/[\s\-_.]+/).filter((w) => w.length >= 3).length
  if (len === 0) return 0
  if (len < 6) return 1
  if (len >= 12 && (classes >= 4 || words >= 4)) return 4
  return classes >= 3 || words >= 3 ? 3 : 2
}
const STRENGTH = [
  { label: '', bar: 'bg-stone-200' },
  { label: 'Too short', bar: 'bg-rose-500' },
  { label: 'Almost there', bar: 'bg-amber-500' },
  { label: 'Good', bar: 'bg-lime-500' },
  { label: 'Strong', bar: 'bg-emerald-500' },
]

/** Password with show/hide; paste and password managers work. Optional live strength meter. */
export function PasswordField({
  label = 'Password',
  value,
  onChange,
  autoComplete,
  meter = false,
  error,
  id,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'new-password' | 'current-password'
  meter?: boolean
  error?: string
  id?: string
}) {
  const [show, setShow] = useState(false)
  // Not "Good" until every rule is met.
  const s = Math.min(strength(value), missingPasswordRules(value).length ? 2 : 4)
  const len = [...value].length
  return (
    <div>
      <TextField
        id={id}
        label={label}
        icon={ShieldCheck}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        maxLength={128}
        spellCheck={false}
        autoCapitalize="off"
        error={error}
        className={meter ? 'mb-2' : undefined}
        trailing={<EyeToggle show={show} onToggle={() => setShow((v) => !v)} />}
        required
      />
      {meter ? (
        <div className="mb-4 px-1">
          <div className="flex gap-1.5">
            {[1, 2, 3, 4].map((i) => (
              <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200">
                <span className={cx('block h-full rounded-full transition-all duration-500', i <= s ? `${STRENGTH[s].bar} w-full` : 'w-0')} />
              </span>
            ))}
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs">
            <span className="text-stone-500">Your password must have:</span>
            <span className="font-semibold text-stone-600">{STRENGTH[s].label}</span>
          </div>
          <ul className="mt-2 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2" aria-live="polite">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(value)
              return (
                <li key={r.key} className={cx('flex items-center gap-1.5 transition-colors duration-300', ok ? 'text-emerald-600' : 'text-stone-500')}>
                  <span
                    className={cx(
                      'flex size-4 shrink-0 items-center justify-center rounded-full transition-all duration-300',
                      ok ? 'bg-emerald-500 text-white' : 'bg-stone-200 text-transparent',
                    )}
                  >
                    {ok ? <Check className="size-3 animate-pop" strokeWidth={3.5} /> : null}
                  </span>
                  <span>
                    {r.label}
                    {r.key === 'length' ? (
                      <span className={cx('ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums', ok ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-100 text-stone-600')}>
                        {len} typed
                      </span>
                    ) : null}
                  </span>
                  <span className="sr-only">{ok ? 'done' : 'missing'}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Confirm-password field with an animated match indicator. */
export function ConfirmPasswordField({ value, onChange, original, error }: { value: string; onChange: (v: string) => void; original: string; error?: string }) {
  const [show, setShow] = useState(false)
  const matches = value.length > 0 && value === original
  return (
    <TextField
      label="Confirm password"
      icon={ShieldCheck}
      type={show ? 'text' : 'password'}
      value={value}
      onChange={onChange}
      autoComplete="new-password"
      maxLength={128}
      spellCheck={false}
      error={error}
      required
      trailing={
        <span className="flex items-center gap-0.5">
          {matches ? (
            <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-white animate-pop" aria-label="Passwords match">
              <Check className="size-3.5" strokeWidth={3} />
            </span>
          ) : null}
          <EyeToggle show={show} onToggle={() => setShow((v) => !v)} />
        </span>
      }
    />
  )
}

/** Six boxes for a one-time code: auto-advance, backspace, arrow keys, and paste of "123 456" all work. */
export function OtpInput({ value, onChange, onComplete, error, autoFocus = true, label = 'Verification code' }: { value: string; onChange: (v: string) => void; onComplete?: (code: string) => void; error?: boolean; autoFocus?: boolean; label?: string }) {
  const refs = useRef<Array<HTMLInputElement | null>>([])
  // `value` keeps positions: an empty box is a space, so typing into box 4 first doesn't shift digits.
  const digits = Array.from({ length: 6 }, (_, i) => (value[i] && value[i] !== ' ' ? value[i] : ''))
  const [shakeKey, setShakeKey] = useState(0)
  useEffect(() => {
    if (error) setShakeKey((k) => k + 1)
  }, [error])
  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus()
  }, [autoFocus])

  function emit(next: string) {
    onChange(next)
    if (/^\d{6}$/.test(next)) onComplete?.(next)
  }
  /** Paste / autofill: take the digits, fill from the first box. */
  function set(text: string) {
    const clean = text.replace(/\D/g, '').slice(0, 6)
    emit(clean)
    return clean
  }
  function setBox(i: number, d: string) {
    const arr = digits.slice()
    arr[i] = d
    emit(arr.map((x) => x || ' ').join('').replace(/\s+$/, ''))
  }

  return (
    <div key={shakeKey} role="group" aria-label={label} className={cx('mb-6 flex justify-between gap-2 sm:gap-3', error && shakeKey ? 'animate-shake' : '')}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          maxLength={i === 0 ? 8 : 1}
          value={d}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '')
            if (v.length > 1) {
              // Paste or OS autofill into a single box
              const c = set(v)
              refs.current[Math.min(c.length, 5)]?.focus()
              return
            }
            setBox(i, v)
            if (v && i < 5) refs.current[i + 1]?.focus()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !digits[i] && i > 0) {
              setBox(i - 1, '')
              refs.current[i - 1]?.focus()
              e.preventDefault()
            }
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus()
          }}
          onPaste={(e) => {
            e.preventDefault()
            const c = set(e.clipboardData.getData('text'))
            refs.current[Math.min(c.length, 5)]?.focus()
          }}
          className={cx(
            'h-14 w-full min-w-0 rounded-2xl border-2 bg-white text-center text-2xl font-bold text-stone-900 shadow-sm outline-none transition-all duration-300 sm:h-16',
            'focus:-translate-y-0.5 focus:shadow-lg',
            error
              ? 'border-rose-300 focus:border-rose-500 focus:shadow-rose-200'
              : d
                ? 'border-orange-400 bg-orange-50/40'
                : 'border-stone-200 focus:border-orange-500 focus:shadow-orange-200/70',
          )}
        />
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ buttons & bits */

export function Button({
  children,
  pending,
  variant = 'primary',
  icon = true,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; icon?: boolean }) {
  const styles = {
    primary:
      'bg-gradient-to-r from-orange-600 via-rose-600 to-fuchsia-600 bg-[length:200%_100%] bg-left text-white shadow-lg shadow-rose-500/25 hover:bg-right hover:shadow-xl hover:shadow-rose-500/30',
    secondary: 'border border-stone-200 bg-white text-stone-800 shadow-sm hover:border-stone-300 hover:bg-stone-50',
    danger: 'bg-rose-600 text-white shadow-lg shadow-rose-600/20 hover:bg-rose-700',
    ghost: 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
  }[variant]
  return (
    <button
      {...props}
      disabled={pending || props.disabled}
      className={cx(
        'group relative inline-flex h-[52px] items-center justify-center gap-2 overflow-hidden rounded-2xl px-6 text-[15px] font-semibold transition-all duration-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60',
        styles,
        className,
      )}
    >
      {variant === 'primary' ? (
        <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-white/25 blur-md transition-all duration-700 group-hover:left-[120%]" />
      ) : null}
      {pending ? <Loader2 className="size-5 animate-spin" /> : null}
      <span className="relative">{children}</span>
      {variant === 'primary' && icon && !pending ? <ArrowRight className="relative size-[18px] transition-transform duration-300 group-hover:translate-x-1" /> : null}
    </button>
  )
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="relative font-semibold text-rose-600 transition-colors hover:text-rose-700 after:absolute after:-bottom-0.5 after:left-0 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-300 hover:after:scale-x-100">
      {children}
    </Link>
  )
}

export function Divider({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-6 flex items-center gap-4 text-xs font-medium uppercase tracking-wider text-stone-400">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-stone-200" />
      {children}
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-stone-200" />
    </div>
  )
}

/** Animated success check (stroke drawing). */
export function SuccessCheck() {
  return (
    <span className="relative mx-auto mb-6 flex size-24 items-center justify-center">
      <span className="absolute inset-0 rounded-full bg-emerald-400/30 animate-ring" />
      <span className="relative flex size-24 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 shadow-xl shadow-emerald-500/30 animate-pop">
        <svg viewBox="0 0 52 52" className="size-12" fill="none" stroke="white" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 27l8 8 16-17" strokeDasharray="40" strokeDashoffset="40" className="animate-draw" />
        </svg>
      </span>
    </span>
  )
}

export function Skeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-14 rounded-2xl bg-gradient-to-r from-stone-100 via-stone-200/70 to-stone-100 bg-[length:200%_100%] animate-shimmer" />
      ))}
    </div>
  )
}
