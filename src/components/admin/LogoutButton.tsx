/** Replaces Payload's logout button: our /auth/logout page revokes the server-side session. */
export function LogoutButton() {
  return (
    <a href="/auth/logout" aria-label="Log out" title="Log out" style={{ display: 'inline-flex', alignItems: 'center', padding: 4 }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3" />
      </svg>
    </a>
  )
}
