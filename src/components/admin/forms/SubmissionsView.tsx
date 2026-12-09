import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'

import { formOptions, listSubmissions, listSubscribers, PAGE_SIZE, parseFilters } from '@/forms/admin'
import { can } from '@/forms/permissions'

import { SubmissionsClient } from './SubmissionsClient'

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null)

/** Forms → Submissions: entries (filters, detail, notes, CSV, email retries) and newsletter subscribers. */
export async function SubmissionsView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, permissions, visibleEntities, locale } = initPageResult
  const sp = (searchParams ?? {}) as Record<string, string | string[] | undefined>
  const allowed = can(req, 'viewSubmissions')

  let content: React.ReactNode
  if (!allowed) {
    content = <p style={{ padding: '40px 0' }}>You do not have access to form submissions.</p>
  } else {
    const tab = sp.tab === 'subscribers' ? 'subscribers' : 'entries'
    const filters = parseFilters(sp)
    const [forms, list, subs] = await Promise.all([
      formOptions(),
      tab === 'entries' ? listSubmissions(filters) : Promise.resolve({ rows: [], total: 0 }),
      tab === 'subscribers' ? listSubscribers(Number(sp.page) || 1) : Promise.resolve([]),
    ])
    content = (
      <SubmissionsClient
        tab={tab}
        forms={forms.map((f) => ({ id: Number(f.id), name: f.name, status: f.status }))}
        filters={filters}
        total={list.total}
        pageSize={PAGE_SIZE}
        rows={list.rows.map((r) => ({ ...r, created_at: iso(r.created_at)!, handled_at: iso(r.handled_at) }))}
        subscribers={subs.map((s) => ({
          ...s,
          created_at: iso(s.created_at)!,
          consented_at: iso(s.consented_at),
          confirmed_at: iso(s.confirmed_at),
          unsubscribed_at: iso(s.unsubscribed_at),
        }))}
        openEntry={typeof sp.entry === 'string' && /^\d+$/.test(sp.entry) ? Number(sp.entry) : null}
        perms={{
          export: can(req, 'exportSubmissions'),
          retry: can(req, 'retryEmails'),
          delete: can(req, 'deleteSubmissions'),
          files: can(req, 'downloadFiles'),
        }}
      />
    )
  }

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <h1 style={{ margin: '24px 0 4px' }}>Form submissions</h1>
        <p style={{ margin: '0 0 20px', opacity: 0.7 }}>Entries from every form, with their email delivery status. Newsletter sign-ups are kept separately under Subscribers.</p>
        {content}
      </Gutter>
    </DefaultTemplate>
  )
}
