import { type LayoutData, walk } from './layout'

/** Visible breadcrumb trail; the same list feeds BreadcrumbList schema. */
export function breadcrumbsFor(page: { role?: string | null; title: string; path?: string | null; seo?: { breadcrumbTitle?: string | null } | null }) {
  if (page.role === 'home') return null
  return [
    { name: 'Home', href: '/' },
    { name: page.seo?.breadcrumbTitle || page.title, href: page.path || '/' },
  ]
}

/** Questions from Accordion blocks marked "FAQ structured data". */
export function faqItems(data: LayoutData) {
  const out: { question: string; answer: string }[] = []
  walk(data, (n) => {
    if (n.type === 'Accordion' && n.props.faqSchema && Array.isArray(n.props.items)) {
      for (const it of n.props.items as { question?: string; answer?: string }[]) out.push({ question: String(it?.question ?? ''), answer: String(it?.answer ?? '') })
    }
  })
  return out
}
