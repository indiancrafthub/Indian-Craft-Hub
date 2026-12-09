import type { Payload } from 'payload'

import type { StaffUser } from '@/auth/roles'

/** The editor's view of a page: latest draft, live state and revision number. */
export async function pageState(payload: Payload, id: number | string, user: StaffUser) {
  const draft = await payload.findByID({ collection: 'pages', id, draft: true, depth: 0, overrideAccess: false, user: user as never, trash: true })
  const live = await payload.findByID({ collection: 'pages', id, draft: false, depth: 0, overrideAccess: true, disableErrors: true, trash: true })
  const isLive = live?._status === 'published' && !live.deletedAt
  let editor: string | null = null
  if (draft.lastEditor) {
    const u = await payload.findByID({ collection: 'users', id: draft.lastEditor as number, depth: 0, overrideAccess: true, disableErrors: true })
    editor = (u as { name?: string } | null)?.name ?? null
  }
  return {
    id: draft.id,
    rev: Number(draft.editRev ?? 0),
    status: draft._status ?? 'draft',
    live: isLive,
    livePath: isLive ? (live!.path ?? null) : null,
    liveUpdatedAt: isLive ? live!.updatedAt : null,
    hasUnpublishedChanges: isLive && draft._status === 'draft',
    updatedAt: draft.updatedAt,
    path: draft.path ?? null,
    deletedAt: draft.deletedAt ?? null,
    lastEditor: editor,
    seoScore: draft.seoScore ?? null,
  }
}

