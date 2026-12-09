import { MANAGERS, PUBLISHERS, type StaffUser } from '@/auth/roles'

export type PagePermissions = {
  /** Open the Page Studio at all. */
  open: boolean
  /** Change layout, title, permalink and role. */
  editContent: boolean
  publish: boolean
  /** SEO title, description, phrases, pillar, social and breadcrumb title. */
  editSeo: boolean
  /** Canonical, noindex/nofollow and sitemap eligibility. */
  editIndexing: boolean
  /** Add or change advanced HTML blocks. */
  editHtml: boolean
  /** Add a page to a site menu. */
  editMenus: boolean
  trash: boolean
}

export function pagePermissions(user: StaffUser | null): PagePermissions {
  const role = user?.role
  const publisher = Boolean(role && PUBLISHERS.includes(role))
  const manager = Boolean(role && MANAGERS.includes(role))
  return {
    open: publisher || role === 'seo_helper',
    editContent: publisher,
    publish: publisher,
    editSeo: publisher || role === 'seo_helper',
    editIndexing: publisher,
    editHtml: manager,
    editMenus: manager,
    trash: publisher,
  }
}
