import Link from 'next/link'
import type { ServerProps } from 'payload'

import { MENU_LOCATIONS } from '@/collections/Menus'

/** "Manage Locations": which menu each place on the site shows, like WordPress. */
export async function MenuLocationsPanel({ payload }: ServerProps) {
  const { docs } = await payload.find({ collection: 'menus', limit: 100, depth: 0, overrideAccess: true })
  const byLoc = new Map<string, { id: number; name: string }>()
  for (const m of docs) for (const l of (m.locations ?? []) as string[]) byLoc.set(l, { id: m.id, name: m.name })
  return (
    <section className="ich-panel" style={{ marginBottom: 20 }}>
      <div className="ich-panel__head">
        <h3>Manage Locations</h3>
        <Link href="/admin/collections/menus/create">+ Create a new menu</Link>
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 13, opacity: 0.7 }}>Your site shows one menu in each location. Open a menu and set its Display location in the right sidebar.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {MENU_LOCATIONS.map((l) => {
          const m = byLoc.get(l.value)
          return (
            <div key={l.value} style={{ border: '1px solid var(--theme-elevation-100)', borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.65 }}>{l.label}</div>
              {m ? (
                <Link href={`/admin/collections/menus/${m.id}`} style={{ fontWeight: 600 }}>
                  {m.name} → Edit
                </Link>
              ) : (
                <span style={{ fontSize: 13, opacity: 0.6 }}>No menu assigned{l.value === 'main' ? ' (shows Blog + categories)' : ''}</span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
