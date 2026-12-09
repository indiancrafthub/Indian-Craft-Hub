'use client'

/**
 * Public-site tracker. Loads nothing until the visitor consents; analytics and advertising consent
 * are separate (Google Consent Mode v2 signals are set to denied by default and updated on choice).
 * All events pass through one dispatcher that applies the documented event map, the allow-listed
 * parameters, redaction and de-duplication. Provider scripts are async and never block rendering.
 */
import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { PublicAnalytics } from '@/analytics/config'
import { EVENT_MAP, type EventName, sanitizeEvent } from '@/analytics/events'
import type { TrackFn } from '@/analytics/track'

type Consent = { analytics: boolean; ads: boolean; decided: boolean }
type Logged = { at: string; name: string; params: Record<string, unknown>; sentTo: string[]; note?: string }

const COOKIE = 'ich_consent'
const UNTRACKED = ['/admin', '/studio', '/preview', '/forms/preview', '/auth', '/api', '/page-api', '/form-api']

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    fbq?: ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown }
    _fbq?: unknown
  }
}

function readConsent(): Consent {
  const m = typeof document !== 'undefined' ? document.cookie.match(/(?:^|;\s*)ich_consent=v1\.a([01])\.m([01])/) : null
  return m ? { analytics: m[1] === '1', ads: m[2] === '1', decided: true } : { analytics: false, ads: false, decided: false }
}
function writeConsent(c: { analytics: boolean; ads: boolean }) {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${COOKIE}=v1.a${c.analytics ? 1 : 0}.m${c.ads ? 1 : 0}.${Math.floor(Date.now() / 1000)}; Max-Age=${60 * 60 * 24 * 180}; Path=/; SameSite=Lax${secure}`
}
function dropCookies(prefixes: string[]) {
  const host = location.hostname
  const domains = ['', host, `.${host}`, `.${host.split('.').slice(-2).join('.')}`]
  for (const c of document.cookie.split(';')) {
    const name = c.split('=')[0].trim()
    if (prefixes.some((p) => name.startsWith(p))) for (const d of domains) document.cookie = `${name}=; Max-Age=0; Path=/${d ? `; Domain=${d}` : ''}`
  }
}
function addScript(id: string, src: string) {
  if (document.getElementById(id)) return
  const s = document.createElement('script')
  s.id = id
  s.async = true
  s.src = src
  document.head.appendChild(s)
}
const untracked = (path: string) => UNTRACKED.some((p) => path === p || path.startsWith(`${p}/`))

export function Tracker({ config }: { config: PublicAnalytics }) {
  const pathname = usePathname()
  const search = useSearchParams()
  const [consent, setConsent] = useState<Consent>({ analytics: false, ads: false, decided: false })
  const [bannerOpen, setBannerOpen] = useState(false)
  const [inspect, setInspect] = useState(config.mode === 'inspect')
  const [log, setLog] = useState<Logged[]>([])
  const consentRef = useRef(consent)
  const lastView = useRef<string | null>(null)
  const prevUrl = useRef<string>('')
  const formsStarted = useRef(new Set<string>())
  const recentClicks = useRef(new Map<string, number>())
  const live = config.mode === 'live'

  // Consent mode defaults (denied) before any tag can load.
  useEffect(() => {
    if (config.mode === 'off') return
    window.dataLayer = window.dataLayer || []
    window.gtag = window.gtag || function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments)
    }
    window.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied', wait_for_update: 500 })
    const c = readConsent()
    setConsent(c)
    consentRef.current = c
    setBannerOpen(!c.decided)
    try {
      if (new URLSearchParams(location.search).get('ich_inspect') === '1') sessionStorage.setItem('ich_inspect', '1')
      if (sessionStorage.getItem('ich_inspect') === '1') setInspect(true)
    } catch {
      /* storage blocked */
    }
  }, [config.mode])

  // Load / update providers when consent changes.
  useEffect(() => {
    consentRef.current = consent
    if (config.mode === 'off' || !consent.decided || !window.gtag) return
    window.gtag('consent', 'update', {
      analytics_storage: consent.analytics ? 'granted' : 'denied',
      ad_storage: consent.ads ? 'granted' : 'denied',
      ad_user_data: consent.ads ? 'granted' : 'denied',
      ad_personalization: consent.ads ? 'granted' : 'denied',
    })
    window.dataLayer!.push({ event: 'ich_consent_update', analytics_consent: consent.analytics, ads_consent: consent.ads })
    if (!consent.analytics) dropCookies(['_ga', '_gid', '_gat'])
    if (!consent.ads) {
      dropCookies(['_fbp', '_fbc', '_gcl'])
      window.fbq?.('consent', 'revoke')
    }
    if (!live) return
    if (config.ga4 && consent.analytics) {
      addScript('ich-gtag', `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(config.ga4)}`)
      window.gtag('js', new Date())
      window.gtag('config', config.ga4, { send_page_view: false, allow_google_signals: consent.ads })
    }
    if (config.gtm && (consent.analytics || consent.ads)) {
      if (!document.getElementById('ich-gtm')) window.dataLayer!.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
      addScript('ich-gtm', `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(config.gtm)}`)
    }
    if (config.metaPixel && consent.ads) {
      if (!window.fbq) {
        const f = function (...args: unknown[]) {
          if (f.callMethod) f.callMethod(...args)
          else f.queue!.push(args)
        } as NonNullable<Window['fbq']>
        f.push = f
        f.loaded = true
        f.version = '2.0'
        f.queue = []
        window.fbq = f
        window._fbq = f
        addScript('ich-fbq', 'https://connect.facebook.net/en_US/fbevents.js')
        window.fbq('init', config.metaPixel)
      }
      window.fbq('consent', 'grant')
    }
  }, [consent, config, live])

  const dispatch = useCallback<TrackFn>(
    (name, params = {}, opts) => {
      const clean = sanitizeEvent(name, params, location.href)
      if (!clean) return
      const c = consentRef.current
      const record = (sentTo: string[], note?: string) => setLog((l) => [{ at: new Date().toLocaleTimeString(), name: clean.name, params: clean.params, sentTo, note }, ...l].slice(0, 40))
      if (opts?.dedupeKey) {
        try {
          const seen = JSON.parse(sessionStorage.getItem('ich_sent') || '[]') as string[]
          if (seen.includes(opts.dedupeKey)) return record([], 'duplicate ignored')
          sessionStorage.setItem('ich_sent', JSON.stringify([...seen, opts.dedupeKey].slice(-100)))
        } catch {
          /* storage blocked: still send once in this page */
        }
      }
      if (!c.analytics && !c.ads) return record([], c.decided ? 'no consent' : 'waiting for consent')
      if (!live) return record([], 'local inspector: nothing sent')
      const sentTo: string[] = []
      const spec = EVENT_MAP[clean.name as EventName]
      const p = { ...clean.params, ...(opts?.dedupeKey && spec.conversion ? { transaction_id: clean.params.transaction_id ?? opts.dedupeKey } : {}) }
      if (c.analytics && config.ga4 && window.gtag) {
        window.gtag('event', clean.name, p)
        sentTo.push('GA4')
      }
      if (config.gtm) {
        window.dataLayer!.push({ event: clean.name, ...p })
        sentTo.push('GTM dataLayer')
      }
      if (c.ads && config.metaPixel && spec.meta && window.fbq) {
        window.fbq('track', spec.meta, {}, opts?.dedupeKey ? { eventID: opts.dedupeKey } : undefined)
        sentTo.push('Meta')
      }
      record(sentTo)
    },
    [config, live],
  )

  // Expose the dispatcher and drain anything queued before hydration.
  useEffect(() => {
    if (config.mode === 'off') return
    window.__ichTrack = dispatch
    const q = window.__ichQueue ?? []
    window.__ichQueue = []
    for (const [n, p, o] of q) dispatch(n, p, o)
    return () => {
      if (window.__ichTrack === dispatch) window.__ichTrack = undefined
    }
  }, [dispatch, config.mode])

  // Exactly one page_view per initial load and per genuine route change.
  useEffect(() => {
    if (config.mode === 'off' || untracked(pathname)) return
    const page = search.get('page')
    const key = `${pathname}${page ? `?page=${page}` : ''}`
    if (lastView.current === key) return
    lastView.current = key
    formsStarted.current.clear()
    const referrer = prevUrl.current || document.referrer
    prevUrl.current = location.href
    // Wait a frame so the new document title is in place.
    const id = requestAnimationFrame(() => dispatch('page_view', { page_location: location.href, page_path: key, page_title: document.title, page_referrer: referrer }))
    return () => cancelAnimationFrame(id)
  }, [pathname, search, dispatch, config.mode])

  // Outbound links, CTAs, form starts, cookie-settings links.
  useEffect(() => {
    if (config.mode === 'off') return
    const onClick = (e: MouseEvent) => {
      const el = e.target as Element | null
      const settings = el?.closest('a[href="#cookie-settings"], [data-cookie-settings]')
      if (settings) {
        e.preventDefault()
        setBannerOpen(true)
        return
      }
      const a = el?.closest('a[href]') as HTMLAnchorElement | null
      const cta = el?.closest('[data-cta]') as HTMLElement | null
      const throttle = (k: string) => {
        const now = Date.now()
        if ((recentClicks.current.get(k) ?? 0) > now - 2000) return true
        recentClicks.current.set(k, now)
        return false
      }
      if (cta && !throttle(`cta:${cta.dataset.cta}:${a?.href ?? ''}`)) dispatch('cta_click', { cta_label: cta.dataset.cta || cta.textContent?.trim(), cta_location: location.pathname, link_url: a?.href })
      if (a && /^https?:/.test(a.href)) {
        const u = new URL(a.href)
        if (u.host !== location.host && !throttle(`out:${u.href}`)) dispatch('click_outbound', { link_domain: u.host, link_url: u.href, outbound: true })
      }
    }
    const onFocus = (e: FocusEvent) => {
      const form = (e.target as Element | null)?.closest?.('form[data-form-id]') as HTMLFormElement | null
      if (!form || form.dataset.preview === 'true') return
      const id = form.dataset.formId!
      if (formsStarted.current.has(id)) return
      formsStarted.current.add(id)
      dispatch('form_start', { form_id: id, form_name: form.dataset.formName })
    }
    document.addEventListener('click', onClick, true)
    document.addEventListener('focusin', onFocus, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('focusin', onFocus, true)
    }
  }, [dispatch, config.mode])

  if (config.mode === 'off') return null

  const choose = (c: { analytics: boolean; ads: boolean }) => {
    writeConsent(c)
    setConsent({ ...c, decided: true })
    setBannerOpen(false)
  }

  return (
    <>
      {bannerOpen ? <ConsentBanner config={config} current={consent} onChoose={choose} onClose={consent.decided ? () => setBannerOpen(false) : undefined} /> : null}
      {inspect ? <Inspector log={log} mode={config.mode} consent={consent} onClear={() => setLog([])} /> : null}
    </>
  )
}

function ConsentBanner({ config, current, onChoose, onClose }: { config: PublicAnalytics; current: Consent; onChoose: (c: { analytics: boolean; ads: boolean }) => void; onClose?: () => void }) {
  const [analytics, setAnalytics] = useState(current.analytics)
  const [ads, setAds] = useState(current.ads)
  const hasAds = Boolean(config.metaPixel || config.metaViaGtm || config.gtm)
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="ich-consent-title" className="fixed inset-x-0 bottom-0 z-50 border-t border-stone-200 bg-white/95 p-4 shadow-2xl backdrop-blur sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-md sm:rounded-2xl sm:border">
      <h2 id="ich-consent-title" className="font-serif text-lg text-stone-900">
        Your privacy choices
      </h2>
      <p className="mt-1 text-sm text-stone-600">
        {config.consent.message}{' '}
        {config.consent.privacyUrl ? (
          <a href={config.consent.privacyUrl} className="underline hover:text-orange-800">
            Privacy policy
          </a>
        ) : null}
      </p>
      <fieldset className="mt-3 space-y-2 text-sm">
        <legend className="sr-only">Optional cookies</legend>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="h-5 w-5 accent-orange-800" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />
          <span>
            <strong>Analytics</strong> <span className="text-stone-500">— how pages are used</span>
          </span>
        </label>
        {hasAds ? (
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-orange-800" checked={ads} onChange={(e) => setAds(e.target.checked)} />
            <span>
              <strong>Advertising</strong> <span className="text-stone-500">— measuring our ads</span>
            </span>
          </label>
        ) : null}
      </fieldset>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-semibold text-stone-800 hover:bg-stone-100" onClick={() => onChoose({ analytics: false, ads: false })}>
          Reject all
        </button>
        <button type="button" className="min-h-11 rounded-lg border border-stone-300 px-4 text-sm font-semibold text-stone-800 hover:bg-stone-100" onClick={() => onChoose({ analytics, ads: hasAds && ads })}>
          Save choices
        </button>
        <button type="button" className="min-h-11 rounded-lg bg-orange-800 px-4 text-sm font-semibold text-white hover:bg-orange-900" onClick={() => onChoose({ analytics: true, ads: hasAds })}>
          Accept all
        </button>
        {onClose ? (
          <button type="button" className="ml-auto min-h-11 px-2 text-sm text-stone-500 underline" onClick={onClose}>
            Close
          </button>
        ) : null}
      </div>
    </div>
  )
}

function Inspector({ log, mode, consent, onClear }: { log: Logged[]; mode: string; consent: Consent; onClear: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <aside aria-label="Analytics event inspector" className="fixed right-2 top-2 z-50 w-[min(26rem,calc(100vw-1rem))] rounded-xl border border-stone-300 bg-stone-900 text-xs text-stone-100 shadow-2xl">
      <div className="flex items-center gap-2 px-3 py-2">
        <strong>Event inspector</strong>
        <span className="text-stone-400">{mode === 'inspect' ? 'local: nothing is sent' : 'live'} · consent A{consent.analytics ? '✓' : '✗'} M{consent.ads ? '✓' : '✗'}</span>
        <button type="button" className="ml-auto underline" onClick={onClear}>
          Clear
        </button>
        <button type="button" className="underline" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Hide' : 'Show'}
        </button>
      </div>
      {open ? (
        <ol className="max-h-72 overflow-auto border-t border-stone-700">
          {log.length === 0 ? <li className="px-3 py-2 text-stone-400">No events yet.</li> : null}
          {log.map((e, i) => (
            <li key={i} className="border-b border-stone-800 px-3 py-1.5" data-inspector-event={e.name}>
              <div>
                <span className="text-stone-400">{e.at}</span> <strong>{e.name}</strong> → {e.sentTo.length ? e.sentTo.join(', ') : <em className="text-amber-300">{e.note}</em>}
              </div>
              <pre className="whitespace-pre-wrap break-all text-stone-300">{JSON.stringify(e.params)}</pre>
            </li>
          ))}
        </ol>
      ) : null}
    </aside>
  )
}
