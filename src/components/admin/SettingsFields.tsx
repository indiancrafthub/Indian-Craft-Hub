import { SERVER_URL } from '@/lib/env'

const box = { marginBottom: 24 } as const
const value = {
  padding: '10px 12px',
  borderRadius: 4,
  background: 'var(--theme-elevation-50)',
  border: '1px solid var(--theme-elevation-150)',
  fontFamily: 'var(--font-mono, monospace)',
} as const
const hint = { fontSize: 13, opacity: 0.7, marginTop: 6 } as const

/** Read-only: the site address comes from NEXT_PUBLIC_SERVER_URL in .env (passkeys and links depend on it). */
export function SiteAddressField() {
  return (
    <div style={box}>
      <label className="field-label">Site address (URL)</label>
      <div style={value}>{SERVER_URL}</div>
      <p style={hint}>Set by NEXT_PUBLIC_SERVER_URL in the .env file. Changing it needs a server restart, and passkeys are tied to this address.</p>
    </div>
  )
}

export function MembershipNote() {
  return (
    <div style={box}>
      <label className="field-label">Membership</label>
      <div style={value}>Invite only</div>
      <p style={hint}>
        Nobody can register on their own. Only the Super Admin adds people, from <a href="/admin/collections/users">Security → Users</a>.
      </p>
    </div>
  )
}
