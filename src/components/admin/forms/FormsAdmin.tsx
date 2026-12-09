'use client'

import { toast, useAuth, useDocumentInfo, useFormFields, useRowLabel } from '@payloadcms/ui'
import { ClipboardList, Inbox, Mail, Send } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useMemo, useState } from 'react'

import { FIELD_TYPES, MERGE_SYSTEM_TAGS, tagsIn, toKey } from '@/forms/types'

import { formsAdmin } from './api'

const useRole = () => (useAuth().user as { role?: string } | null)?.role ?? ''
const isManager = (role: string) => role === 'owner' || role === 'admin'

const box = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: 10,
  padding: 16,
  background: 'var(--theme-elevation-0)',
  marginBottom: 20,
} as const
const btn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 12px',
  borderRadius: 6,
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-50)',
  color: 'var(--theme-text)',
  cursor: 'pointer',
  fontSize: 13,
} as const
const chip = {
  display: 'inline-block',
  padding: '2px 8px',
  margin: '0 6px 6px 0',
  borderRadius: 999,
  fontSize: 12,
  fontFamily: 'ui-monospace, monospace',
  background: 'var(--theme-elevation-100)',
  border: 'none',
  color: 'var(--theme-text)',
  cursor: 'pointer',
} as const

/** "Forms" group in the admin menu (owner/admin): All forms, Submissions, Email settings. */
export function FormsNav() {
  const role = useRole()
  const pathname = usePathname()
  const [open, setOpen] = useState(true)
  if (!isManager(role)) return null
  const links = [
    { href: '/admin/collections/forms', label: 'All forms', Icon: ClipboardList },
    { href: '/admin/forms/submissions', label: 'Submissions', Icon: Inbox },
    ...(role === 'owner' ? [{ href: '/admin/globals/form-email-settings', label: 'Email settings', Icon: Mail }] : []),
  ]
  return (
    <div className="nav-group" style={{ marginTop: 8 }}>
      <button type="button" className="nav-group__toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="nav-group__label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ClipboardList size={14} /> Forms
        </span>
        <span style={{ fontSize: 10, opacity: 0.6, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform .2s' }}>▼</span>
      </button>
      {open ? (
        <div className="nav-group__content">
          {links.map(({ href, label, Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`)
            return (
              <Link
                key={href}
                href={href}
                prefetch={false}
                className={`nav__link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <Icon size={16} style={{ opacity: 0.75, flexShrink: 0 }} />
                <span className="nav__link-label">{label}</span>
              </Link>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

const TYPE_LABEL = Object.fromEntries(FIELD_TYPES.map((t) => [t.value, t.label]))

/** Builder row title: "Email address · Email *  [email]". */
export function FieldRowLabel() {
  const { data, rowNumber } = useRowLabel<{ type?: string; label?: string; key?: string; required?: boolean; rules?: unknown[] }>()
  return (
    <span>
      {data?.label || `Field ${(rowNumber ?? 0) + 1}`}
      <span style={{ opacity: 0.6 }}>
        {' '}
        · {TYPE_LABEL[data?.type ?? 'text'] ?? data?.type}
        {data?.required ? ' · required' : ''}
        {data?.rules?.length ? ' · conditional' : ''}
      </span>
      {data?.key ? <code style={{ marginLeft: 8, fontSize: 11, opacity: 0.7 }}>{`{{${data.key}}}`}</code> : null}
    </span>
  )
}

/** Above the forms table: shortcuts and what the statuses mean. */
export function FormsListPanel() {
  const role = useRole()
  return (
    <div style={{ ...box, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, justifyContent: 'space-between' }}>
      <p style={{ margin: 0, fontSize: 13, opacity: 0.8, maxWidth: 640 }}>
        <strong>Draft</strong> forms are only visible in Preview. <strong>Published</strong> forms accept entries wherever they are placed. <strong>Paused</strong> forms show
        their unavailable message. <strong>Archived</strong> forms disappear from pages. Select rows and use <em>Edit</em> to change several statuses at once; use the
        document menu to duplicate.
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <Link href="/admin/forms/submissions" style={btn}>
          <Inbox size={14} /> Submissions
        </Link>
        {role === 'owner' ? (
          <Link href="/admin/globals/form-email-settings" style={btn}>
            <Mail size={14} /> Email settings
          </Link>
        ) : null}
      </div>
    </div>
  )
}

/** Sidebar: how to place this form, plus quick links. */
export function EmbedHelp() {
  const { id } = useDocumentInfo()
  const slug = useFormFields(([f]) => f.slug?.value as string | undefined)
  const status = useFormFields(([f]) => f.status?.value as string | undefined)
  if (!id) return <p style={{ fontSize: 12, opacity: 0.7 }}>Save the form to get preview and embed options.</p>
  return (
    <div style={{ fontSize: 12, lineHeight: 1.5, opacity: 0.85, marginTop: 8 }}>
      <p style={{ margin: '0 0 6px' }}>
        <strong>Place it:</strong> in a post, add the <em>Form</em> block and choose this form{status !== 'published' ? ' (publish it first)' : ''}. Changes here update every placement.
      </p>
      {slug === 'contact' ? <p style={{ margin: '0 0 6px' }}>This form is also shown on <code>/contact</code>.</p> : null}
      <p style={{ margin: 0, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <a href={`/forms/preview/${id}`} target="_blank" rel="noreferrer">
          Preview
        </a>
        <Link href={`/admin/forms/submissions?form=${id}`}>Entries</Link>
      </p>
    </div>
  )
}

type Preview = { subject: string; text: string; html: string; to: string[] }

/** Emails tab: available merge tags, unknown-tag warnings, preview and test send. */
export function EmailTagsHelper() {
  const { id } = useDocumentInfo()
  const state = useFormFields(([f]) => f)
  const [preview, setPreview] = useState<(Preview & { which: string }) | null>(null)
  const [busy, setBusy] = useState('')

  const { fields, warnings } = useMemo(() => {
    const rows: { key: string; label: string; sensitive: boolean; type: string; saved: boolean }[] = []
    for (let i = 0; i < 300; i++) {
      const type = state[`fields.${i}.type`]?.value as string | undefined
      if (type === undefined) break
      if (type === 'heading' || type === 'submit') continue
      const label = String(state[`fields.${i}.label`]?.value ?? '')
      const key = String(state[`fields.${i}.key`]?.value ?? '')
      rows.push({ key: key || toKey(label || type), label, type, sensitive: Boolean(state[`fields.${i}.sensitive`]?.value) || type === 'file', saved: Boolean(key) })
    }
    const known = new Set<string>([...MERGE_SYSTEM_TAGS, ...rows.map((r) => r.key)])
    const hidden = new Set(rows.filter((r) => r.sensitive).map((r) => r.key))
    const w: string[] = []
    const check = (path: string, name: string, visitor: boolean) => {
      for (const t of tagsIn(state[path]?.value as string)) {
        if (!known.has(t)) w.push(`${name}: {{${t}}} is not a field key or system tag; it will be blank.`)
        else if (visitor && hidden.has(t)) w.push(`${name}: {{${t}}} is sensitive or a file; it is left out of visitor emails.`)
      }
    }
    check('notification.subject', 'Team subject', false)
    check('notification.body', 'Team body', false)
    if (state['acknowledgement.enabled']?.value) {
      check('acknowledgement.subject', 'Acknowledgement subject', true)
      check('acknowledgement.body', 'Acknowledgement body', true)
      check('acknowledgement.signature', 'Signature', true)
    }
    return { fields: rows, warnings: w }
  }, [state])

  const copy = (tag: string) => {
    void navigator.clipboard?.writeText(`{{${tag}}}`)
    toast.success(`Copied {{${tag}}}`)
  }

  async function run(op: 'preview-email' | 'test-form-email', which: 'acknowledgement' | 'notification') {
    if (!id) return toast.error('Save the form first.')
    setBusy(`${op}-${which}`)
    try {
      const res = await formsAdmin<Preview & { ok: boolean; status?: string; error?: string; to?: string }>(op, { formId: id, which })
      if (op === 'preview-email') setPreview({ ...res, which })
      else if (res.ok) toast.success(`Test accepted by the mail server for ${res.to}.`)
      else toast.error(`Test not sent (${res.status}): ${res.error ?? 'unknown error'}. It stays queued for retry.`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div style={box}>
      <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Merge tags</p>
      <p style={{ margin: '0 0 8px', fontSize: 12, opacity: 0.75 }}>Click a tag to copy it. Field tags use the field key, which never changes after the first save.</p>
      <div>
        {fields.map((f) => (
          <button type="button" key={f.key} style={chip} onClick={() => copy(f.key)} title={`${f.label}${f.sensitive ? ' (not in visitor emails)' : ''}${f.saved ? '' : ' (key set on save)'}`}>
            {`{{${f.key}}}`}
            {f.sensitive ? ' 🔒' : ''}
          </button>
        ))}
        {MERGE_SYSTEM_TAGS.map((t) => (
          <button type="button" key={t} style={{ ...chip, background: 'var(--theme-elevation-150)' }} onClick={() => copy(t)}>
            {`{{${t}}}`}
          </button>
        ))}
      </div>
      {warnings.length ? (
        <ul role="status" style={{ margin: '10px 0 0', padding: '8px 12px 8px 28px', borderRadius: 6, background: 'rgba(217,119,6,.12)', color: 'var(--theme-text)', fontSize: 13 }}>
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <button type="button" style={btn} disabled={!!busy} onClick={() => run('preview-email', 'notification')}>
          Preview team email
        </button>
        <button type="button" style={btn} disabled={!!busy} onClick={() => run('test-form-email', 'notification')}>
          <Send size={13} /> Test team email to me
        </button>
        <button type="button" style={btn} disabled={!!busy} onClick={() => run('preview-email', 'acknowledgement')}>
          Preview acknowledgement
        </button>
        <button type="button" style={btn} disabled={!!busy} onClick={() => run('test-form-email', 'acknowledgement')}>
          <Send size={13} /> Test acknowledgement to me
        </button>
      </div>
      <p style={{ margin: '6px 0 0', fontSize: 12, opacity: 0.65 }}>Preview and test use the last saved version with sample answers; tests go only to your own address.</p>
      {preview ? (
        <div style={{ marginTop: 12 }}>
          <p style={{ margin: '0 0 6px', fontSize: 13 }}>
            <strong>{preview.which === 'notification' ? 'Team email' : 'Acknowledgement'}:</strong> {preview.subject}
          </p>
          <iframe title="Email preview" sandbox="" srcDoc={preview.html} style={{ width: '100%', height: 320, border: '1px solid var(--theme-elevation-150)', borderRadius: 6, background: '#fff' }} />
          <details style={{ marginTop: 6, fontSize: 12 }}>
            <summary>Plain-text version</summary>
            <pre style={{ whiteSpace: 'pre-wrap' }}>{preview.text}</pre>
          </details>
        </div>
      ) : null}
    </div>
  )
}

/** Email settings: send a test email through the configured SMTP account. */
export function TestEmailPanel() {
  const { user } = useAuth()
  const [to, setTo] = useState('')
  const [result, setResult] = useState<string>('')
  const [busy, setBusy] = useState(false)
  async function send() {
    setBusy(true)
    setResult('')
    try {
      const r = await formsAdmin<{ ok: boolean; status: string; error?: string; response?: string; to: string }>('test-email', { to: to || undefined })
      setResult(r.ok ? `Accepted by the mail server for ${r.to} (${r.response ?? 'OK'}). Check the inbox.` : `Not sent (${r.status}): ${r.error ?? 'unknown error'}`)
    } catch (e) {
      setResult((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div style={{ ...box, marginTop: 20 }}>
      <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Send a test email</p>
      <p style={{ margin: '0 0 10px', fontSize: 12, opacity: 0.75 }}>Uses the saved sender settings and the SMTP account from the server’s environment variables.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder={(user as { email?: string } | null)?.email ?? 'you@example.com'}
          aria-label="Send the test to"
          style={{ flex: '1 1 240px', height: 36, padding: '0 10px', borderRadius: 6, border: '1px solid var(--theme-elevation-200)', background: 'var(--theme-input-bg, var(--theme-elevation-0))', color: 'var(--theme-text)' }}
        />
        <button type="button" style={btn} onClick={send} disabled={busy}>
          <Send size={13} /> {busy ? 'Sending…' : 'Send test'}
        </button>
      </div>
      {result ? (
        <p role="status" style={{ margin: '10px 0 0', fontSize: 13 }}>
          {result}
        </p>
      ) : null}
    </div>
  )
}
