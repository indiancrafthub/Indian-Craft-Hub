import { FileText, FolderTree, Image as ImageIcon, PenLine, Plus, Search, Settings2, Sparkles, Upload, Users } from 'lucide-react'
import Link from 'next/link'
import type { ServerProps } from 'payload'

import { getBrand } from '@/lib/brand'

const STATUS: Record<string, [string, string]> = {
  published: ['ich-badge--published', 'Published'],
  in_review: ['ich-badge--review', 'In review'],
  changes_requested: ['ich-badge--changes', 'Changes requested'],
  draft: ['ich-badge--draft', 'Draft'],
}

/** Dashboard home: welcome banner, live counts, quick actions, recent posts and activity. */
export async function Dashboard({ payload, user }: ServerProps) {
  const u = user as { id: number; name?: string; role?: string } | undefined
  if (!u) return null
  const role = u.role ?? ''
  const manager = role === 'owner' || role === 'admin'
  const opts = { user: u, overrideAccess: false } as const
  const count = (collection: 'posts' | 'categories' | 'media' | 'users' | 'seo-suggestions', where?: object) =>
    payload
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .count({ collection, where: where as any, ...opts })
      .then((r) => r.totalDocs)
      .catch(() => 0)

  const [brand, published, drafts, review, categories, media, team, seo, recent, activity] = await Promise.all([
    getBrand(),
    count('posts', { _status: { equals: 'published' } }),
    count('posts', { _status: { equals: 'draft' } }),
    count('posts', { reviewStatus: { equals: 'in_review' } }),
    count('categories'),
    count('media'),
    count('users'),
    count('seo-suggestions', { status: { equals: 'pending' } }),
    payload.find({ collection: 'posts', sort: '-updatedAt', limit: 6, depth: 0, draft: true, ...opts }).catch(() => null),
    manager ? payload.find({ collection: 'audit-logs', sort: '-createdAt', limit: 7, depth: 0, ...opts }).catch(() => null) : null,
  ])

  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: brand.timezone }).format(new Date()))
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const first = (u.name ?? '').split(' ')[0]

  const stats = [
    { label: 'Published posts', value: published, icon: FileText, tone: '#16a34a', href: '/admin/collections/posts?where[_status][equals]=published' },
    { label: 'Drafts', value: drafts, icon: PenLine, tone: '#64748b', href: '/admin/collections/posts?where[_status][equals]=draft' },
    { label: 'Waiting for review', value: review, icon: Sparkles, tone: '#d97706', href: '/admin/collections/posts?where[reviewStatus][equals]=in_review' },
    { label: 'Categories', value: categories, icon: FolderTree, tone: '#0284c7', href: '/admin/collections/categories' },
    { label: 'Media files', value: media, icon: ImageIcon, tone: '#c026d3', href: '/admin/collections/media' },
    { label: 'SEO suggestions', value: seo, icon: Search, tone: '#0d9488', href: '/admin/collections/seo-suggestions' },
    ...(manager ? [{ label: 'Team members', value: team, icon: Users, tone: '#e11d48', href: '/admin/collections/users' }] : []),
  ]

  const actions = [
    { label: 'New post', href: '/admin/collections/posts/create', icon: Plus, primary: true },
    { label: 'Upload media', href: '/admin/collections/media/create', icon: Upload },
    ...(role === 'owner' ? [{ label: 'Create user', href: '/admin/collections/users', icon: Users }] : []),
    ...(manager ? [{ label: 'General settings', href: '/admin/globals/site-settings', icon: Settings2 }] : []),
  ]

  return (
    <div className="ich-dash">
      <section className="ich-hero">
        <span className="ich-hero__eyebrow">
          <Sparkles size={13} /> {brand.name || 'Dashboard'}
        </span>
        <h1>
          {greet}
          {first ? `, ${first}` : ''} 👋
        </h1>
        <p>{brand.tagline || 'Here’s what’s happening on your site today.'}</p>
        <div className="ich-hero__actions">
          {actions.map((a, i) => (
            <Link key={a.label} href={a.href} className={`ich-chip${a.primary ? ' ich-chip--primary' : ''}`} style={{ animationDelay: `${0.15 + i * 0.07}s` }}>
              <a.icon size={15} /> {a.label}
            </Link>
          ))}
          <a href="/" target="_blank" rel="noopener" className="ich-chip" style={{ animationDelay: `${0.15 + actions.length * 0.07}s` }}>
            View site ↗
          </a>
        </div>
      </section>

      <section className="ich-stats">
        {stats.map((s, i) => (
          <Link key={s.label} href={s.href} className="ich-stat" style={{ ['--ich-tone' as string]: s.tone, animationDelay: `${0.1 + i * 0.06}s` }}>
            <span className="ich-stat__icon">
              <s.icon size={20} />
            </span>
            <div className="ich-stat__value">{s.value.toLocaleString('en-IN')}</div>
            <div className="ich-stat__label">{s.label}</div>
          </Link>
        ))}
      </section>

      <section className="ich-grid">
        <div className="ich-panel" style={{ animationDelay: '0.25s' }}>
          <div className="ich-panel__head">
            <h3>
              <FileText size={17} /> Recent posts
            </h3>
            <Link href="/admin/collections/posts">View all →</Link>
          </div>
          {recent?.docs.length ? (
            recent.docs.map((p, i) => {
              const doc = p as { id: number; title?: string; _status?: string; reviewStatus?: string; updatedAt?: string }
              const key = doc._status === 'published' ? 'published' : (doc.reviewStatus ?? 'draft')
              const [cls, label] = STATUS[key] ?? STATUS.draft
              return (
                <Link key={doc.id} href={`/admin/collections/posts/${doc.id}`} className="ich-row" style={{ animationDelay: `${0.3 + i * 0.05}s` }}>
                  <span className="ich-row__title">{doc.title || 'Untitled'}</span>
                  <span className={`ich-badge ${cls}`}>{label}</span>
                  <span className="ich-row__meta">{doc.updatedAt ? new Date(doc.updatedAt).toLocaleDateString('en-IN', { timeZone: brand.timezone }) : ''}</span>
                </Link>
              )
            })
          ) : (
            <div className="ich-empty">
              No posts yet. <Link href="/admin/collections/posts/create">Write the first one →</Link>
            </div>
          )}
        </div>

        {manager ? (
          <div className="ich-panel" style={{ animationDelay: '0.32s' }}>
            <div className="ich-panel__head">
              <h3>
                <Sparkles size={17} /> Recent activity
              </h3>
              <Link href="/admin/collections/audit-logs">Audit log →</Link>
            </div>
            {activity?.docs.length ? (
              activity.docs.map((e, i) => {
                const ev = e as { id: number; event?: string; outcome?: string; email?: string; createdAt?: string }
                const color = ev.outcome === 'failure' ? '#e11d48' : ev.outcome === 'success' ? '#16a34a' : '#94a3b8'
                return (
                  <div key={ev.id} className="ich-row" style={{ animationDelay: `${0.35 + i * 0.05}s` }}>
                    <span className="ich-dot" style={{ background: color }} />
                    <span className="ich-row__title" style={{ fontWeight: 500 }}>
                      {(ev.event ?? '').replace(/[._]/g, ' ')}
                      {ev.email ? <span style={{ opacity: 0.55 }}> · {ev.email}</span> : null}
                    </span>
                    <span className="ich-row__meta">
                      {ev.createdAt ? new Date(ev.createdAt).toLocaleString('en-IN', { timeZone: brand.timezone, hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) : ''}
                    </span>
                  </div>
                )
              })
            ) : (
              <div className="ich-empty">No activity yet.</div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  )
}
