import { after, NextResponse } from 'next/server'

import { audit } from '@/auth/audit'
import { COOKIES, CSRF_HEADER, SITE_ORIGIN } from '@/auth/config'
import { tx } from '@/auth/db'
import { readCookie, reqInfo } from '@/auth/request'
import type { StaffUser } from '@/auth/roles'
import { getSubmission, listSubmissions, parseFilters, toCsv } from '@/forms/admin'
import { buildAcknowledgement, buildNotification, formatWhen, type MergeInput, senderFor } from '@/forms/emails'
import { readStoredFile, mimeOf, safeName } from '@/forms/files'
import { deleteSubmissions, enqueue, processDueJobs, retryJob } from '@/forms/jobs'
import { loadEmailSettings, loadForm, toPublicForm } from '@/forms/load'
import { conversionId } from '@/analytics/conversion'
import { confirmSubscription, unsubscribe } from '@/forms/newsletter'
import { can, type FormPermission } from '@/forms/permissions'
import { handleSubmission } from '@/forms/submit'
import type { FileKind } from '@/forms/types'
import type { StoredEntry } from '@/forms/validate'
import { getBrand } from '@/lib/brand'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const MAX_BODY = 21 * 1024 * 1024
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

/** Send queued emails straight after the response (the mail worker picks up anything left over). */
const kick = (ids: number[]) => {
  if (ids.length) after(() => processDueJobs({ ids }).catch((e) => console.error(`[forms] send after submit failed: ${(e as Error).message}`)))
}

async function staff(request: Request): Promise<StaffUser | null> {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: request.headers })
  const u = user as unknown as StaffUser | null
  return u && u.status === 'active' ? u : null
}

async function requirePermission(request: Request, permission: FormPermission) {
  const user = await staff(request)
  return user && can({ user }, permission) ? user : null
}

const sameOrigin = (request: Request) => request.headers.get('origin') === SITE_ORIGIN

export async function GET(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const url = new URL(request.url)

  if (action === 'export') {
    const user = await requirePermission(request, 'exportSubmissions')
    if (!user) return json({ error: 'Not allowed' }, 403)
    const filters = parseFilters(Object.fromEntries(url.searchParams))
    const { rows } = await listSubmissions({ ...filters, page: 1 }, 10000)
    await audit({ event: 'forms.export', outcome: 'success', actorId: user.id, details: { rows: rows.length, form: filters.form || 'all' } })
    return new NextResponse(toCsv(rows), {
      headers: {
        ...NO_STORE,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="form-entries-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    })
  }

  if (action === 'file') {
    const user = await requirePermission(request, 'downloadFiles')
    if (!user) return json({ error: 'Not allowed' }, 403)
    const id = url.searchParams.get('id') || ''
    if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: 'Not found' }, 404)
    const { q } = await import('@/auth/db')
    const { rows } = await q<{ storage: string; original_name: string; mime_kind: FileKind }>(`SELECT storage, original_name, mime_kind FROM ich_form_files WHERE id = $1`, [id])
    if (!rows[0]) return json({ error: 'Not found' }, 404)
    const buf = await readStoredFile(rows[0].storage).catch(() => null)
    if (!buf) return json({ error: 'File missing' }, 404)
    const name = safeName(rows[0].original_name)
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        ...NO_STORE,
        'Content-Type': mimeOf(rows[0].mime_kind),
        'Content-Disposition': `attachment; filename="${name.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    })
  }

  return json({ error: 'Not found' }, 404)
}

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const length = Number(request.headers.get('content-length') || 0)
  if (length > MAX_BODY) return json({ ok: false, message: 'The upload is too large.' }, 413)

  // Public: a visitor submits a form.
  if (action === 'submit') {
    if (!sameOrigin(request)) return json({ ok: false, message: 'Security check failed. Reload the page and try again.' }, 403)
    let form: FormData
    try {
      form = await request.formData()
    } catch {
      return json({ ok: false, message: 'Invalid request.' }, 400)
    }
    try {
      const { result, jobIds } = await handleSubmission(form, reqInfo(request.headers))
      kick(jobIds)
      return json(result.body, result.status)
    } catch (error) {
      console.error(`[forms] submit failed: ${(error as Error).message}`)
      return json({ ok: false, message: 'Sorry, something went wrong on our side. Your answers are still here: please try again.' }, 500)
    }
  }

  // Public: newsletter confirmation (button on /newsletter/confirm, works without JavaScript).
  if (action === 'confirm') {
    const body = await request.formData().catch(() => null)
    const token = String(body?.get('token') ?? '')
    const { result, jobIds } = await confirmSubscription(token)
    kick(jobIds)
    // A signed, non-reversible id lets the page send one sign_up conversion (deduplicated by id).
    const conv = result === 'confirmed' ? `&c=${conversionId(token)}` : ''
    return NextResponse.redirect(new URL(`/newsletter/confirm?result=${result}${conv}`, SITE_ORIGIN), 303)
  }

  // Public: unsubscribe (page button, or RFC 8058 one-click from the mail app). No login needed.
  if (action === 'unsubscribe') {
    const url = new URL(request.url)
    const body = await request.formData().catch(() => null)
    const s = String(body?.get('s') ?? url.searchParams.get('s') ?? '')
    const t = String(body?.get('t') ?? url.searchParams.get('t') ?? '')
    const ok = await unsubscribe(s, t)
    if (body?.get('List-Unsubscribe') === 'One-Click') return json({ ok })
    return NextResponse.redirect(new URL(`/newsletter/unsubscribe?result=${ok ? 'done' : 'invalid'}`, SITE_ORIGIN), 303)
  }

  // Staff actions: same origin + double-submit CSRF token + explicit permission per action.
  if (action === 'admin') {
    const csrfCookie = readCookie(request.headers, COOKIES.csrf)
    if (!sameOrigin(request) || !csrfCookie || request.headers.get(CSRF_HEADER) !== csrfCookie) {
      return json({ error: 'Security check failed. Reload the page and try again.', code: 'csrf' }, 403)
    }
    const user = await staff(request)
    if (!user) return json({ error: 'Please sign in again.' }, 401)
    let body: Record<string, unknown>
    try {
      body = (await request.json()) as Record<string, unknown>
    } catch {
      return json({ error: 'Invalid request.' }, 400)
    }
    try {
      return await adminAction(user, body)
    } catch (error) {
      console.error(`[forms] admin action ${String(body.op)} failed: ${(error as Error).message}`)
      return json({ error: 'Something went wrong. Please try again.' }, 500)
    }
  }

  return json({ error: 'Not found' }, 404)
}

const ids = (v: unknown) => (Array.isArray(v) ? v : [v]).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500)

async function adminAction(user: StaffUser, body: Record<string, unknown>) {
  const { q } = await import('@/auth/db')
  const allowed = (p: FormPermission) => can({ user }, p)
  const deny = () => json({ error: 'You do not have permission to do that.' }, 403)

  switch (body.op) {
    case 'mark': {
      if (!allowed('viewSubmissions')) return deny()
      const list = ids(body.ids)
      const sets: string[] = []
      if (typeof body.read === 'boolean') sets.push(`is_read = ${body.read}`)
      if (typeof body.spam === 'boolean') sets.push(`is_spam = ${body.spam}`)
      if (body.handled === true) sets.push(`handled_at = now(), handled_by = ${Number(user.id)}`)
      if (body.handled === false) sets.push('handled_at = NULL, handled_by = NULL')
      if (!sets.length || !list.length) return json({ error: 'Nothing to change.' }, 400)
      await q(`UPDATE ich_form_submissions SET ${sets.join(', ')} WHERE id = ANY($1::bigint[])`, [list])
      return json({ ok: true })
    }
    case 'note': {
      if (!allowed('viewSubmissions')) return deny()
      const [id] = ids(body.id)
      await q(`UPDATE ich_form_submissions SET note = $2 WHERE id = $1`, [id, String(body.note ?? '').slice(0, 5000) || null])
      return json({ ok: true })
    }
    case 'retry': {
      if (!allowed('retryEmails')) return deny()
      const [id] = ids(body.jobId)
      const ok = id ? await retryJob(id) : false
      if (!ok) return json({ error: 'Only failed emails can be retried.' }, 400)
      await audit({ event: 'forms.email_retried', outcome: 'success', actorId: user.id, details: { job: id } })
      await processDueJobs({ ids: [id] })
      const { rows } = await q<{ status: string; last_error: string | null }>(`SELECT status, last_error FROM ich_form_jobs WHERE id = $1`, [id])
      return json({ ok: true, status: rows[0]?.status, error: rows[0]?.last_error })
    }
    case 'delete': {
      if (!allowed('deleteSubmissions')) return deny()
      const n = await deleteSubmissions(ids(body.ids))
      await audit({ event: 'forms.entries_deleted', outcome: 'success', actorId: user.id, details: { count: n } })
      return json({ ok: true, deleted: n })
    }
    case 'delete-subscriber': {
      if (!allowed('deleteSubmissions')) return deny()
      const id = String(body.id ?? '')
      if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: 'Invalid request.' }, 400)
      await q(`DELETE FROM ich_newsletter_subscriptions WHERE id = $1`, [id])
      await audit({ event: 'forms.subscriber_deleted', outcome: 'success', actorId: user.id })
      return json({ ok: true })
    }
    case 'get': {
      if (!allowed('viewSubmissions')) return deny()
      const [id] = ids(body.id)
      const entry = id ? await getSubmission(id) : null
      if (!entry) return json({ error: 'Not found' }, 404)
      if (!entry.is_read) await q(`UPDATE ich_form_submissions SET is_read = true WHERE id = $1`, [id])
      return json({ ok: true, entry })
    }
    case 'test-email': {
      if (!allowed('emailSettings')) return deny()
      const to = String(body.to || user.email).trim()
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)) return json({ error: 'Enter a valid email address.' }, 400)
      const settings = await loadEmailSettings()
      const sender = await senderFor(settings)
      const id = await tx((db) =>
        enqueue(db, {
          kind: 'test',
          mail: {
            from: sender,
            to: [to],
            subject: 'Test email from your website forms',
            text: `This is a test from Forms → Email settings.\n\nSender: ${sender.name} <${sender.address}>\nDefault recipient: ${settings.defaultRecipient || '(not set)'}`,
            html: `<p>This is a test from Forms → Email settings.</p><p>Sender: ${sender.name.replace(/[<>&]/g, '')} &lt;${sender.address}&gt;</p>`,
          },
        }),
      )
      await processDueJobs({ ids: [id] })
      return jobReply(id, user, to)
    }
    case 'preview-email':
    case 'test-form-email': {
      if (!allowed('manageForms')) return deny()
      const form = await loadForm({ id: Number(body.formId) })
      if (!form) return json({ error: 'Save the form first.' }, 404)
      const which = body.which === 'notification' ? 'notification' : 'acknowledgement'
      const settings = await loadEmailSettings()
      const sender = await senderFor(settings)
      const def = toPublicForm(form)
      const entries: StoredEntry[] = def.fields
        .filter((f) => !['heading', 'submit'].includes(f.type))
        .map((f) => {
          const display =
            f.type === 'email' ? user.email : f.choices[0]?.label ?? (f.type === 'consent' ? 'Yes' : f.type === 'file' ? 'example.pdf' : `Sample ${f.label.toLowerCase()}`)
          return { key: f.key, label: f.label, type: f.type, value: display, display, sensitive: f.sensitive || f.type === 'file' }
        })
      const brand = await getBrand()
      const input: MergeInput = { form, entries, ref: 'F000000-TEST', when: await formatWhen(new Date()), sourcePath: '/contact', siteName: brand.name || sender.name }
      const built =
        which === 'notification'
          ? buildNotification({ ...form, notification: { ...form.notification, recipients: [user.email], cc: [], bcc: [], routeField: null } }, settings, sender, input, { replyTo: user.email })
          : buildAcknowledgement(form, sender, input, user.email)
      if (!built.mail) return json({ error: built.skipReason || 'Nothing to send.' }, 400)
      if (body.op === 'preview-email') return json({ ok: true, subject: built.mail.subject, text: built.mail.text, html: built.mail.html, to: built.mail.to })
      const mail = { ...built.mail, subject: `[TEST] ${built.mail.subject}` }
      const id = await tx((db) => enqueue(db, { kind: 'test', mail }))
      await processDueJobs({ ids: [id] })
      return jobReply(id, user, user.email)
    }
    default:
      return json({ error: 'Unknown action.' }, 400)
  }
}

async function jobReply(id: number, user: StaffUser, to: string) {
  const { q } = await import('@/auth/db')
  const { rows } = await q<{ status: string; last_error: string | null; provider_response: string | null }>(
    `SELECT status, last_error, provider_response FROM ich_form_jobs WHERE id = $1`,
    [id],
  )
  const r = rows[0]
  await audit({ event: 'forms.test_email', outcome: r?.status === 'accepted' ? 'success' : 'failure', actorId: user.id, details: { status: r?.status } })
  return json({ ok: r?.status === 'accepted', status: r?.status, to, error: r?.last_error, response: r?.provider_response })
}
