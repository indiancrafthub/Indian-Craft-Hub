'use client'

import { toast } from '@payloadcms/ui'
import { Download, RefreshCw, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import type { Filters, SubmissionRow } from '@/forms/admin'

import { formsAdmin } from './api'

type JobStatus = 'pending' | 'sending' | 'accepted' | 'failed' | 'skipped'
type Row = Omit<SubmissionRow, 'created_at' | 'handled_at'> & { created_at: string; handled_at: string | null }
type Subscriber = {
  id: string
  email: string
  list: string
  status: string
  first_name: string | null
  consent_version: string | null
  consented_at: string | null
  confirmed_at: string | null
  unsubscribed_at: string | null
  source_form_name: string | null
  source_path: string | null
  created_at: string
}
type Entry = Row & {
  jobs: { id: number; kind: string; status: JobStatus; attempts: number; last_error: string | null; provider_response: string | null; accepted_at: string | null; next_attempt_at: string; has_mail: boolean; to: string | null }[]
  files: { id: string; field_key: string; original_name: string; size_bytes: number; mime_kind: string }[]
}

type Props = {
  tab: 'entries' | 'subscribers'
  forms: { id: number; name: string; status: string }[]
  filters: Filters
  total: number
  pageSize: number
  rows: Row[]
  subscribers: Subscriber[]
  openEntry: number | null
  perms: { export: boolean; retry: boolean; delete: boolean; files: boolean }
}

const STATUS: Record<JobStatus, [string, string]> = {
  pending: ['Queued', '#64748b'],
  sending: ['Sending', '#0284c7'],
  accepted: ['Accepted by mail server', '#16a34a'],
  failed: ['Failed', '#dc2626'],
  skipped: ['Not sent', '#a16207'],
}

const cell = { padding: '10px 8px', borderBottom: '1px solid var(--theme-elevation-100)', verticalAlign: 'top', fontSize: 13 } as const
const control = {
  height: 34,
  padding: '0 8px',
  borderRadius: 6,
  border: '1px solid var(--theme-elevation-200)',
  background: 'var(--theme-input-bg, var(--theme-elevation-0))',
  color: 'var(--theme-text)',
  fontSize: 13,
} as const
const btn = { ...control, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', background: 'var(--theme-elevation-50)' } as const

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '')

function Badge({ status, label }: { status: JobStatus | null; label: string }) {
  if (!status) return <span style={{ opacity: 0.4 }}>—</span>
  const [text, color] = STATUS[status]
  return (
    <span title={`${label}: ${text}`} style={{ display: 'inline-block', padding: '1px 8px', borderRadius: 999, fontSize: 11, color: '#fff', background: color, whiteSpace: 'nowrap' }}>
      {text}
    </span>
  )
}

export function SubmissionsClient(p: Props) {
  const router = useRouter()
  const [selected, setSelected] = useState<number[]>([])
  const [entry, setEntry] = useState<Entry | null>(null)
  const [note, setNote] = useState('')

  const open = useCallback(async (id: number) => {
    try {
      const r = await formsAdmin<{ entry: Entry }>('get', { id })
      setEntry(r.entry)
      setNote(r.entry.note ?? '')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }, [])

  useEffect(() => {
    if (p.openEntry) void open(p.openEntry)
  }, [p.openEntry, open])

  async function act(op: string, body: Record<string, unknown>, ok: string) {
    try {
      await formsAdmin(op, body)
      toast.success(ok)
      setSelected([])
      router.refresh()
      if (entry && (body.ids as number[] | undefined)?.includes(entry.id)) void open(entry.id)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  async function retry(jobId: number) {
    try {
      const r = await formsAdmin<{ status: string; error?: string }>('retry', { jobId })
      if (r.status === 'accepted') toast.success('Accepted by the mail server.')
      else toast.info(`Retry queued (${r.status})${r.error ? `: ${r.error}` : ''}`)
      if (entry) void open(entry.id)
      router.refresh()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const query = new URLSearchParams(Object.entries(p.filters).filter(([k, v]) => v && k !== 'page').map(([k, v]) => [k, String(v)]))
  const pages = Math.max(1, Math.ceil(p.total / p.pageSize))
  const page = p.filters.page || 1
  const allChecked = p.rows.length > 0 && p.rows.every((r) => selected.includes(r.id))

  const tabs = (
    <div style={{ display: 'flex', gap: 4, marginBottom: 16, borderBottom: '1px solid var(--theme-elevation-150)' }}>
      {(['entries', 'subscribers'] as const).map((t) => (
        <a
          key={t}
          href={`/admin/forms/submissions${t === 'subscribers' ? '?tab=subscribers' : ''}`}
          style={{
            padding: '8px 14px',
            textDecoration: 'none',
            color: 'var(--theme-text)',
            borderBottom: p.tab === t ? '2px solid var(--theme-success-500, #16a34a)' : '2px solid transparent',
            fontWeight: p.tab === t ? 600 : 400,
          }}
        >
          {t === 'entries' ? 'Entries' : 'Newsletter subscribers'}
        </a>
      ))}
    </div>
  )

  if (p.tab === 'subscribers') {
    return (
      <div>
        {tabs}
        <p style={{ fontSize: 13, opacity: 0.7 }}>Subscriptions are separate from enquiries and from staff accounts. Pending = waiting for the email confirmation.</p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Email', 'List', 'Status', 'Consent', 'Signed up', 'Confirmed', 'Source', ''].map((h) => (
                  <th key={h} style={{ ...cell, textAlign: 'left', fontWeight: 600 }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.subscribers.map((s) => (
                <tr key={s.id}>
                  <td style={cell}>
                    {s.email}
                    {s.first_name ? <div style={{ opacity: 0.6 }}>{s.first_name}</div> : null}
                  </td>
                  <td style={cell}>{s.list}</td>
                  <td style={cell}>{s.status}</td>
                  <td style={cell}>
                    {s.consent_version} · {fmt(s.consented_at)}
                  </td>
                  <td style={cell}>{fmt(s.created_at)}</td>
                  <td style={cell}>{s.unsubscribed_at ? `Unsubscribed ${fmt(s.unsubscribed_at)}` : fmt(s.confirmed_at)}</td>
                  <td style={cell}>
                    {s.source_form_name}
                    <div style={{ opacity: 0.6 }}>{s.source_path}</div>
                  </td>
                  <td style={cell}>
                    {p.perms.delete ? (
                      <button
                        type="button"
                        style={btn}
                        onClick={() => confirm(`Permanently delete the subscription for ${s.email}? This cannot be undone.`) && act('delete-subscriber', { id: s.id }, 'Subscriber deleted')}
                      >
                        Delete
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {!p.subscribers.length ? (
                <tr>
                  <td style={cell} colSpan={8}>
                    No subscribers yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <div>
      {tabs}
      <form method="get" action="/admin/forms/submissions" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <select name="form" defaultValue={p.filters.form} style={control} aria-label="Form">
          <option value="">All forms</option>
          {p.forms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} ({f.status})
            </option>
          ))}
        </select>
        <input type="date" name="from" defaultValue={p.filters.from} style={control} aria-label="From date" />
        <input type="date" name="to" defaultValue={p.filters.to} style={control} aria-label="To date" />
        <select name="read" defaultValue={p.filters.read} style={control} aria-label="Read state">
          <option value="">Read + unread</option>
          <option value="unread">Unread</option>
          <option value="read">Read</option>
        </select>
        <select name="handled" defaultValue={p.filters.handled} style={control} aria-label="Handled">
          <option value="">Open + handled</option>
          <option value="open">Open</option>
          <option value="handled">Handled</option>
        </select>
        <select name="spam" defaultValue={p.filters.spam} style={control} aria-label="Spam">
          <option value="">Not spam</option>
          <option value="spam">Spam only</option>
          <option value="all">Spam + not spam</option>
        </select>
        <select name="delivery" defaultValue={p.filters.delivery} style={control} aria-label="Email status">
          <option value="">Any email status</option>
          <option value="failed">An email failed</option>
          <option value="pending">An email is queued</option>
          <option value="skipped">An email was not sent</option>
          <option value="accepted">Accepted by mail server</option>
        </select>
        <input type="search" name="q" defaultValue={p.filters.q} placeholder="Search reference, email, text" style={{ ...control, minWidth: 200 }} />
        <button type="submit" style={btn}>
          Filter
        </button>
        <a href="/admin/forms/submissions" style={{ fontSize: 13 }}>
          Reset
        </a>
        {p.perms.export ? (
          <a href={`/form-api/export?${query}`} style={{ ...btn, textDecoration: 'none', marginLeft: 'auto' }}>
            <Download size={14} /> Export CSV
          </a>
        ) : null}
      </form>

      {selected.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>{selected.length} selected:</strong>
          <button type="button" style={btn} onClick={() => act('mark', { ids: selected, read: true }, 'Marked as read')}>
            Mark read
          </button>
          <button type="button" style={btn} onClick={() => act('mark', { ids: selected, read: false }, 'Marked as unread')}>
            Mark unread
          </button>
          <button type="button" style={btn} onClick={() => act('mark', { ids: selected, handled: true }, 'Marked as handled')}>
            Mark handled
          </button>
          <button type="button" style={btn} onClick={() => act('mark', { ids: selected, spam: true }, 'Marked as spam')}>
            Spam
          </button>
          <button type="button" style={btn} onClick={() => act('mark', { ids: selected, spam: false }, 'Marked as not spam')}>
            Not spam
          </button>
          {p.perms.delete ? (
            <button
              type="button"
              style={{ ...btn, color: '#dc2626' }}
              onClick={() => confirm(`Permanently delete ${selected.length} entr${selected.length > 1 ? 'ies' : 'y'} and their attachments? This cannot be undone.`) && act('delete', { ids: selected }, 'Deleted')}
            >
              Delete
            </button>
          ) : null}
        </div>
      ) : null}

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={cell}>
                <input type="checkbox" aria-label="Select all" checked={allChecked} onChange={(e) => setSelected(e.target.checked ? p.rows.map((r) => r.id) : [])} />
              </th>
              {['Received', 'Form', 'From', 'Page', 'Team email', 'Acknowledgement', 'State'].map((h) => (
                <th key={h} style={{ ...cell, textAlign: 'left', fontWeight: 600 }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r) => {
              const who = r.data?.find((d) => /name/.test(d.key))?.display
              return (
                <tr key={r.id} style={{ fontWeight: r.is_read ? 400 : 600, cursor: 'pointer' }} onClick={() => open(r.id)}>
                  <td style={cell} onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.ref}`}
                      checked={selected.includes(r.id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
                    />
                  </td>
                  <td style={cell}>
                    {fmt(r.created_at)}
                    <div style={{ opacity: 0.55, fontWeight: 400, fontFamily: 'ui-monospace, monospace', fontSize: 11 }}>{r.ref}</div>
                  </td>
                  <td style={cell}>
                    {r.form_name}
                    <div style={{ opacity: 0.55, fontWeight: 400, fontSize: 11 }}>v{r.form_version}</div>
                  </td>
                  <td style={cell}>
                    {who || ''}
                    <div style={{ opacity: 0.6, fontWeight: 400 }}>{r.visitor_email}</div>
                  </td>
                  <td style={{ ...cell, fontWeight: 400 }}>{r.source_path}</td>
                  <td style={cell}>
                    <Badge status={r.notification_status} label="Team email" />
                  </td>
                  <td style={cell}>
                    <Badge status={r.ack_status} label="Acknowledgement" />
                  </td>
                  <td style={{ ...cell, fontWeight: 400 }}>
                    {r.is_spam ? 'Spam' : r.handled_at ? 'Handled' : r.is_read ? 'Read' : 'New'}
                    {r.file_count ? ` · ${r.file_count} file${r.file_count > 1 ? 's' : ''}` : ''}
                    {r.note ? ' · note' : ''}
                  </td>
                </tr>
              )
            })}
            {!p.rows.length ? (
              <tr>
                <td style={cell} colSpan={8}>
                  No entries match these filters.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12, fontSize: 13 }}>
        <span>
          {p.total} entr{p.total === 1 ? 'y' : 'ies'} · page {page} of {pages}
        </span>
        {page > 1 ? <a href={`/admin/forms/submissions?${query}&page=${page - 1}`}>← Previous</a> : null}
        {page < pages ? <a href={`/admin/forms/submissions?${query}&page=${page + 1}`}>Next →</a> : null}
      </div>

      {entry ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Entry ${entry.ref}`}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 200, display: 'flex', justifyContent: 'flex-end' }}
          onClick={() => setEntry(null)}
          onKeyDown={(e) => e.key === 'Escape' && setEntry(null)}
        >
          <div
            style={{ width: 'min(640px, 100%)', height: '100%', overflowY: 'auto', background: 'var(--theme-bg)', padding: 24, boxShadow: '-8px 0 24px rgba(0,0,0,.15)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>{entry.form_name}</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, opacity: 0.7 }}>
                  {entry.ref} · {fmt(entry.created_at)} · form version {entry.form_version} · from <code>{entry.source_path}</code>
                  {entry.source_title ? ` (${entry.source_title})` : ''}
                </p>
                {entry.is_spam ? <p style={{ color: '#dc2626', fontSize: 13 }}>Flagged as spam{entry.spam_reason ? `: ${entry.spam_reason}` : ''}. No emails were sent.</p> : null}
              </div>
              <button type="button" style={btn} onClick={() => setEntry(null)} aria-label="Close" autoFocus>
                <X size={14} />
              </button>
            </div>

            <dl style={{ margin: '20px 0' }}>
              {entry.data.map((d) => (
                <div key={d.key} style={{ padding: '8px 0', borderBottom: '1px solid var(--theme-elevation-100)' }}>
                  <dt style={{ fontSize: 12, opacity: 0.65 }}>
                    {d.label} <code style={{ fontSize: 11 }}>{d.key}</code>
                  </dt>
                  <dd style={{ margin: '2px 0 0', whiteSpace: 'pre-wrap' }}>
                    {d.type === 'file'
                      ? entry.files
                          .filter((f) => f.field_key === d.key)
                          .map((f) =>
                            p.perms.files ? (
                              <div key={f.id}>
                                <a href={`/form-api/file?id=${f.id}`}>{f.original_name}</a> <span style={{ opacity: 0.6 }}>({Math.ceil(f.size_bytes / 1024)} KB)</span>
                              </div>
                            ) : (
                              <div key={f.id}>{f.original_name}</div>
                            ),
                          )
                      : d.display || <span style={{ opacity: 0.4 }}>—</span>}
                    {d.consentText ? <div style={{ fontSize: 12, opacity: 0.7 }}>Agreed to: “{d.consentText}”</div> : null}
                  </dd>
                </div>
              ))}
            </dl>

            <h3 style={{ margin: '0 0 8px' }}>Emails</h3>
            {entry.jobs.length ? (
              entry.jobs.map((j) => (
                <div key={j.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--theme-elevation-100)', fontSize: 13 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong>{j.kind === 'notification' ? 'Team notification' : j.kind === 'acknowledgement' ? 'Visitor acknowledgement' : j.kind}</strong>
                    <Badge status={j.status} label={j.kind} />
                    {j.to ? <span style={{ opacity: 0.7 }}>to {j.to}</span> : null}
                    {p.perms.retry && j.has_mail && (j.status === 'failed' || j.status === 'skipped') ? (
                      <button type="button" style={btn} onClick={() => retry(j.id)}>
                        <RefreshCw size={13} /> Retry
                      </button>
                    ) : null}
                  </div>
                  <div style={{ opacity: 0.7, marginTop: 2 }}>
                    {j.attempts} attempt{j.attempts === 1 ? '' : 's'}
                    {j.accepted_at ? ` · accepted ${fmt(j.accepted_at)}` : ''}
                    {j.status === 'pending' && j.attempts ? ` · next try ${fmt(j.next_attempt_at)}` : ''}
                    {j.provider_response ? ` · server said: ${j.provider_response}` : ''}
                    {j.last_error ? <div style={{ color: j.status === 'failed' ? '#dc2626' : undefined }}>{j.last_error}</div> : null}
                  </div>
                </div>
              ))
            ) : (
              <p style={{ fontSize: 13, opacity: 0.7 }}>No emails for this entry.</p>
            )}

            <h3 style={{ margin: '20px 0 8px' }}>Private note</h3>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} style={{ ...control, height: 'auto', width: '100%', padding: 8 }} aria-label="Private note" />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" style={btn} onClick={() => act('note', { id: entry.id, note }, 'Note saved')}>
                Save note
              </button>
              {entry.handled_at ? (
                <button type="button" style={btn} onClick={() => act('mark', { ids: [entry.id], handled: false }, 'Reopened')}>
                  Reopen (handled {fmt(entry.handled_at)}
                  {entry.handled_by_name ? ` by ${entry.handled_by_name}` : ''})
                </button>
              ) : (
                <button type="button" style={btn} onClick={() => act('mark', { ids: [entry.id], handled: true }, 'Marked as handled')}>
                  Mark handled
                </button>
              )}
              <button type="button" style={btn} onClick={() => act('mark', { ids: [entry.id], spam: !entry.is_spam }, entry.is_spam ? 'Marked as not spam' : 'Marked as spam')}>
                {entry.is_spam ? 'Not spam' : 'Mark as spam'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
