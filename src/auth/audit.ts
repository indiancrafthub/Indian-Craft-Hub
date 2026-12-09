export type AuditEvent =
  | 'owner_setup.link_created'
  | 'owner_setup.link_rejected'
  | 'owner_setup.claim_rejected'
  | 'owner_setup.completed'
  | 'owner_setup.reset_by_cli'
  | 'registration.started'
  | 'registration.email_changed'
  | 'registration.abandoned'
  | 'email_otp.sent'
  | 'email_otp.delivery_failed'
  | 'email_otp.verified'
  | 'email_otp.failed'
  | 'email_otp.expired'
  | 'email_otp.locked'
  | 'login.password_ok'
  | 'login.password_failed'
  | 'login.mfa_ok'
  | 'login.mfa_failed'
  | 'login.recovery_code_used'
  | 'logout'
  | 'session.revoked_all'
  | 'reauth.ok'
  | 'reauth.failed'
  | 'mfa.totp_enrolled'
  | 'mfa.passkey_enrolled'
  | 'mfa.passkey_removed'
  | 'mfa.recovery_codes_generated'
  | 'mfa.reset_by_cli'
  | 'password.reset_requested'
  | 'password.reset_completed'
  | 'email.change_requested'
  | 'email.changed'
  | 'invitation.created'
  | 'invitation.revoked'
  | 'invitation.accepted'
  | 'user.create_started'
  | 'user.created'
  | 'invitation.rejected'
  | 'role.changed'
  | 'role.change_rejected'
  | 'user.disabled'
  | 'user.enabled'
  | 'account.activated'
  | 'forms.export'
  | 'forms.entries_deleted'
  | 'forms.email_retried'
  | 'forms.test_email'
  | 'forms.subscriber_deleted'
  | 'seo.suggestion_applied'
  | 'seo.indexing_changed'
  | 'seo.group_reset'
  | 'analytics.settings_changed'
  | 'analytics.connected'
  | 'analytics.disconnected'
  | 'analytics.access_granted'
  | 'perf.test_run'
  | 'ai.settings_changed'
  | 'ai.applied'

type Details = Record<string, string | number | boolean | null | undefined>

/** Keys that must never be written to the audit log, whatever the caller passes. */
const FORBIDDEN_KEY = /pass(word)?|otp|code|token|secret|recovery|hash|cookie|credential|key/i

function sanitise(details: Details = {}): Details {
  const clean: Details = {}
  for (const [k, v] of Object.entries(details)) {
    if (FORBIDDEN_KEY.test(k)) continue
    clean[k] = typeof v === 'string' ? v.slice(0, 200) : v
  }
  return clean
}

export type AuditInput = {
  event: AuditEvent
  outcome: 'success' | 'failure' | 'info'
  actorId?: number | null
  subjectUserId?: number | null
  email?: string | null
  ip?: string | null
  userAgent?: string | null
  details?: Details
}

/** Append-only audit record. Failure to audit never breaks the user's request. */
export async function audit(input: AuditInput): Promise<void> {
  try {
    const { getPayloadClient } = await import('@/lib/payload')
    const payload = await getPayloadClient()
    await payload.create({
      collection: 'audit-logs',
      overrideAccess: true,
      data: {
        event: input.event,
        outcome: input.outcome,
        actor: input.actorId ?? undefined,
        subjectUser: input.subjectUserId ?? undefined,
        email: input.email ?? undefined,
        ip: input.ip ?? undefined,
        userAgent: input.userAgent?.slice(0, 300) ?? undefined,
        details: sanitise(input.details),
      },
    })
  } catch (error) {
    console.error(`[audit] could not record ${input.event}: ${(error as Error).message}`)
  }
}
