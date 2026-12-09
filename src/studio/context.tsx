'use client'

import { createContext, useContext } from 'react'

import type { SiteContext } from '@/site-pages/analysis'
import type { PagePermissions } from '@/site-pages/permissions'
import type { PageSchemaFields, PageSeo } from '@/site-pages/seo'

export type DocFields = { title: string; slug: string; role: string; seo: PageSeo; schema: PageSchemaFields }

export type PageStatus = {
  id: number
  rev: number
  status: string
  live: boolean
  livePath: string | null
  liveUpdatedAt: string | null
  hasUnpublishedChanges: boolean
  updatedAt: string
  path: string | null
  deletedAt: string | null
  lastEditor: string | null
  seoScore: number | null
}

export type SiteInfo = {
  siteName: string
  tagline: string
  origin: string
  logoUrl: string | null
  language: string
  defaultDescription: string
  noindexEnv: boolean
  defaultIndexing: string
  defaultFollowing: string
}

export type StudioCtx = {
  pageId: number
  doc: DocFields
  setDoc: (patch: Partial<DocFields>) => void
  setSeo: (patch: Partial<PageSeo>) => void
  setSchema: (patch: Partial<PageSchemaFields>) => void
  perms: PagePermissions
  site: SiteInfo
  status: PageStatus
  siteContext: SiteContext | null
  path: string
  markDirty: () => void
  loadRevision: (versionId: string) => Promise<void>
}

export const StudioContext = createContext<StudioCtx | null>(null)
export const useStudio = () => {
  const c = useContext(StudioContext)
  if (!c) throw new Error('StudioContext missing')
  return c
}
