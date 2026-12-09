import Link from 'next/link'

import type { NavLink } from '@/lib/menus'

function A({ item, className }: { item: NavLink; className?: string }) {
  const cls = [className, item.className].filter(Boolean).join(' ')
  const external = item.newTab || /^(https?:|mailto:|tel:)/i.test(item.href)
  if (external) {
    return (
      <a href={item.href} className={cls} title={item.title} rel={item.rel} target={item.newTab ? '_blank' : undefined}>
        {item.label}
      </a>
    )
  }
  return (
    <Link href={item.href} className={cls} title={item.title} rel={item.rel}>
      {item.label}
    </Link>
  )
}

/** Desktop header menu with hover / keyboard dropdowns for sub items. */
export function HeaderMenu({ items }: { items: NavLink[] }) {
  return (
    <ul className="hidden items-center gap-x-1 text-sm md:flex">
      {items.map((item, i) => (
        <li key={i} className="group relative">
          <span className="flex items-center">
            <A item={item} className="rounded-lg px-3 py-2 font-medium text-stone-700 transition hover:bg-orange-50 hover:text-orange-800" />
            {item.children.length ? <span aria-hidden className="-ml-2 pr-2 text-[10px] text-stone-400">▼</span> : null}
          </span>
          {item.children.length ? (
            <ul className="invisible absolute left-0 top-full z-30 min-w-56 translate-y-1 rounded-xl border border-stone-200 bg-white p-1.5 opacity-0 shadow-xl transition group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
              {item.children.map((c, j) => (
                <li key={j} className="group/sub relative">
                  <A item={c} className="block rounded-lg px-3 py-2 text-stone-700 hover:bg-orange-50 hover:text-orange-800" />
                  {c.description ? <p className="px-3 pb-2 text-xs text-stone-500">{c.description}</p> : null}
                  {c.children.length ? (
                    <ul className="invisible absolute left-full top-0 z-30 min-w-52 rounded-xl border border-stone-200 bg-white p-1.5 opacity-0 shadow-xl transition group-focus-within/sub:visible group-focus-within/sub:opacity-100 group-hover/sub:visible group-hover/sub:opacity-100">
                      {c.children.map((g, k) => (
                        <li key={k}>
                          <A item={g} className="block rounded-lg px-3 py-2 text-stone-700 hover:bg-orange-50 hover:text-orange-800" />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

/** Mobile side menu: a disclosure button that opens the full list with indented sub items. */
export function MobileMenu({ items }: { items: NavLink[] }) {
  const render = (list: NavLink[], depth: number) => (
    <ul className={depth ? 'ml-4 border-l border-stone-200 pl-2' : ''}>
      {list.map((item, i) => (
        <li key={i}>
          <A item={item} className="block rounded-lg px-3 py-2 text-stone-700 hover:bg-orange-50" />
          {item.children.length ? render(item.children, depth + 1) : null}
        </li>
      ))}
    </ul>
  )
  return (
    <details className="relative md:hidden">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        ☰ Menu
      </summary>
      <div className="absolute right-0 z-40 mt-2 max-h-[70vh] w-72 overflow-y-auto rounded-xl border border-stone-200 bg-white p-2 text-sm shadow-xl">{render(items, 0)}</div>
    </details>
  )
}

/** Footer menu: top-level items as columns with their sub items listed below. */
export function FooterMenu({ items }: { items: NavLink[] }) {
  return (
    <ul className="flex flex-wrap gap-x-10 gap-y-6 text-sm">
      {items.map((item, i) => (
        <li key={i}>
          <A item={item} className="font-semibold text-stone-800 hover:text-orange-800" />
          {item.children.length ? (
            <ul className="mt-2 space-y-1.5">
              {item.children.map((c, j) => (
                <li key={j}>
                  <A item={c} className="text-stone-500 hover:text-orange-800" />
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
