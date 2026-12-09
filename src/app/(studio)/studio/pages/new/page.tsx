import { STARTERS } from '@/site-pages/starters'
import { studioUser } from '@/studio/server'
import { NewPageForm } from '@/studio/NewPageForm'

export const dynamic = 'force-dynamic'

export default async function NewPage() {
  const { payload, user, perms } = await studioUser('/studio/pages/new')
  if (!perms.editContent) return <p style={{ padding: 24 }}>Your role cannot create pages.</p>
  const [templates, singles] = await Promise.all([
    payload.find({ collection: 'page-templates', where: { kind: { equals: 'layout' } }, sort: 'name', limit: 100, depth: 0, overrideAccess: false, user: user as never }),
    payload.find({ collection: 'pages', where: { role: { in: ['home', 'blog', 'contact', 'about'] } }, draft: true, pagination: false, depth: 0, overrideAccess: true, trash: true, select: { role: true } }),
  ])
  return (
    <NewPageForm
      starters={STARTERS.map((s) => ({ ...s }))}
      templates={templates.docs.map((t) => ({ id: t.id, name: t.name, description: t.description ?? '' }))}
      takenRoles={[...new Set(singles.docs.map((d) => d.role ?? ''))]}
    />
  )
}
