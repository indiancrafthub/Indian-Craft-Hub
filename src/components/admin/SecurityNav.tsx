import type { ServerProps } from 'payload'

/** Extra admin nav links: account security for everyone, staff management for owners/admins. */
export function SecurityNav({ user }: ServerProps) {
  const role = (user as { role?: string } | undefined)?.role
  const link = { display: 'block', padding: '6px 0', fontSize: 14, textDecoration: 'none' } as const
  return (
    <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--theme-elevation-100)' }}>
      <div style={{ fontSize: 12, textTransform: 'uppercase', opacity: 0.6, marginBottom: 4 }}>Account</div>
      <a href="/auth/account" style={link}>
        Security &amp; MFA
      </a>
      {role === 'owner' || role === 'admin' ? (
        <a href="/auth/staff" style={link}>
          Staff &amp; invitations
        </a>
      ) : null}
    </div>
  )
}
