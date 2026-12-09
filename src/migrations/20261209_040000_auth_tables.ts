import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Hand-written: authentication state that Payload doesn't manage. Kept outside Payload collections so
 * nothing here is reachable through the admin UI, REST or GraphQL, and so security-critical steps can be
 * single atomic SQL statements. Secrets are never stored in plain text: only SHA-256 (random tokens),
 * HMAC-SHA256 (codes), Argon2id (passwords) or AES-256-GCM (TOTP seeds).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'author';

  -- Singleton: who (if anyone) has claimed / completed first-owner setup.
  CREATE TABLE "ich_auth_setup" (
    "id" smallint PRIMARY KEY CHECK ("id" = 1),
    "owner_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
    "claimed_at" timestamptz,
    "activated_at" timestamptz
  );
  INSERT INTO "ich_auth_setup" ("id") VALUES (1);

  -- Short-lived single-use owner setup links created by the local CLI.
  CREATE TABLE "ich_auth_setup_tokens" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "token_hash" text NOT NULL UNIQUE,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "expires_at" timestamptz NOT NULL,
    "used_at" timestamptz,
    "revoked_at" timestamptz
  );

  -- Staff invitations: email-bound, role-bound, expiring, single-use.
  CREATE TABLE "ich_auth_invitations" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "email" text NOT NULL,
    "role" text NOT NULL CHECK ("role" IN ('owner','admin','editor','author','seo_helper')),
    "token_hash" text NOT NULL UNIQUE,
    "invited_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "expires_at" timestamptz NOT NULL,
    "accepted_at" timestamptz,
    "accepted_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
    "revoked_at" timestamptz
  );
  CREATE INDEX "ich_auth_invitations_email_idx" ON "ich_auth_invitations" (lower("email"));

  -- Pending sign-ups (before the email is verified). No CMS privileges of any kind.
  CREATE TABLE "ich_auth_registrations" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "purpose" text NOT NULL CHECK ("purpose" IN ('owner_setup','invite')),
    "setup_token_id" uuid REFERENCES "ich_auth_setup_tokens"("id") ON DELETE SET NULL,
    "invitation_id" uuid REFERENCES "ich_auth_invitations"("id") ON DELETE SET NULL,
    "full_name" text NOT NULL,
    "email" text NOT NULL,
    "mobile_e164" text NOT NULL,
    "password_hash" text NOT NULL,
    "role" text NOT NULL,
    "status" text NOT NULL DEFAULT 'pending_email' CHECK ("status" IN ('pending_email','completed','abandoned')),
    "token_hash" text NOT NULL UNIQUE,
    "ip" text,
    "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "expires_at" timestamptz NOT NULL
  );
  CREATE INDEX "ich_auth_registrations_email_idx" ON "ich_auth_registrations" (lower("email"), "status");

  -- Email one-time-code challenges. Only an HMAC of the code is stored.
  CREATE TABLE "ich_auth_challenges" (
    "id" uuid PRIMARY KEY,
    "purpose" text NOT NULL CHECK ("purpose" IN ('registration_email','email_change','password_reset')),
    "registration_id" uuid REFERENCES "ich_auth_registrations"("id") ON DELETE CASCADE,
    "user_id" integer REFERENCES "users"("id") ON DELETE CASCADE,
    "email" text NOT NULL,
    "code_hmac" text NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "expires_at" timestamptz NOT NULL,
    "attempts" integer NOT NULL DEFAULT 0,
    "max_attempts" integer NOT NULL,
    "consumed_at" timestamptz,
    "superseded_at" timestamptz,
    "delivery_status" text NOT NULL DEFAULT 'pending' CHECK ("delivery_status" IN ('pending','sent','failed')),
    "delivered_at" timestamptz,
    CHECK (("registration_id" IS NULL) <> ("user_id" IS NULL))
  );
  CREATE INDEX "ich_auth_challenges_reg_idx" ON "ich_auth_challenges" ("registration_id", "purpose", "created_at" DESC);
  CREATE INDEX "ich_auth_challenges_user_idx" ON "ich_auth_challenges" ("user_id", "purpose", "created_at" DESC);

  -- Persistent rate-limit events (keys are HMACs, not raw emails/IPs).
  CREATE TABLE "ich_auth_rate_events" (
    "id" bigserial PRIMARY KEY,
    "bucket" text NOT NULL,
    "key_hash" text NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX "ich_auth_rate_events_lookup_idx" ON "ich_auth_rate_events" ("bucket", "key_hash", "created_at");

  -- Password hashes (Argon2id), kept out of the Payload users table entirely.
  CREATE TABLE "ich_auth_credentials" (
    "user_id" integer PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
    "password_hash" text NOT NULL,
    "updated_at" timestamptz NOT NULL DEFAULT now()
  );

  -- Server-side sessions; the cookie holds a random token, we store its SHA-256.
  CREATE TABLE "ich_auth_sessions" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "token_hash" text NOT NULL UNIQUE,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "stage" text NOT NULL CHECK ("stage" IN ('mfa','enrol','full')),
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "last_seen_at" timestamptz NOT NULL DEFAULT now(),
    "expires_at" timestamptz NOT NULL,
    "idle_expires_at" timestamptz NOT NULL,
    "reauth_at" timestamptz,
    "reauth_pending_at" timestamptz,
    "mfa_failures" integer NOT NULL DEFAULT 0,
    "revoked_at" timestamptz,
    "revoke_reason" text,
    "ip" text,
    "user_agent" text
  );
  CREATE INDEX "ich_auth_sessions_user_idx" ON "ich_auth_sessions" ("user_id") WHERE "revoked_at" IS NULL;

  -- Authenticator-app secrets (AES-256-GCM). At most one confirmed per user.
  CREATE TABLE "ich_auth_totp" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "secret_enc" text NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "confirmed_at" timestamptz,
    "last_used_step" bigint
  );
  CREATE UNIQUE INDEX "ich_auth_totp_one_confirmed" ON "ich_auth_totp" ("user_id") WHERE "confirmed_at" IS NOT NULL;

  CREATE TABLE "ich_auth_passkeys" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "credential_id" text NOT NULL UNIQUE,
    "public_key" text NOT NULL,
    "counter" bigint NOT NULL DEFAULT 0,
    "transports" text,
    "name" text NOT NULL DEFAULT 'Passkey',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "last_used_at" timestamptz
  );

  CREATE TABLE "ich_auth_webauthn_challenges" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "session_id" uuid NOT NULL REFERENCES "ich_auth_sessions"("id") ON DELETE CASCADE,
    "purpose" text NOT NULL,
    "challenge" text NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "expires_at" timestamptz NOT NULL,
    "consumed_at" timestamptz
  );

  -- Single-use recovery codes, stored as keyed HMACs.
  CREATE TABLE "ich_auth_recovery_codes" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "code_hmac" text NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "used_at" timestamptz,
    UNIQUE ("user_id", "code_hmac")
  );
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "ich_auth_recovery_codes";
  DROP TABLE IF EXISTS "ich_auth_webauthn_challenges";
  DROP TABLE IF EXISTS "ich_auth_passkeys";
  DROP TABLE IF EXISTS "ich_auth_totp";
  DROP TABLE IF EXISTS "ich_auth_sessions";
  DROP TABLE IF EXISTS "ich_auth_credentials";
  DROP TABLE IF EXISTS "ich_auth_rate_events";
  DROP TABLE IF EXISTS "ich_auth_challenges";
  DROP TABLE IF EXISTS "ich_auth_registrations";
  DROP TABLE IF EXISTS "ich_auth_invitations";
  DROP TABLE IF EXISTS "ich_auth_setup_tokens";
  DROP TABLE IF EXISTS "ich_auth_setup";
  ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
  `)
}
