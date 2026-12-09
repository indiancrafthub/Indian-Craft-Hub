import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Hand-written: Forms module data that Payload does not manage. Entries, attachments, email jobs and
 * newsletter subscriptions live outside Payload collections, so they are never exposed through the
 * REST/GraphQL API; every read goes through permission-checked server code. An entry and its email
 * jobs are written in one transaction.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  -- Exact definition each entry was validated against (labels, rules, choices).
  CREATE TABLE IF NOT EXISTS "ich_form_versions" (
    "form_id" integer NOT NULL,
    "version" integer NOT NULL,
    "definition" jsonb NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY ("form_id", "version")
  );

  CREATE TABLE IF NOT EXISTS "ich_form_submissions" (
    "id" bigserial PRIMARY KEY,
    "ref" text NOT NULL UNIQUE,
    "form_id" integer REFERENCES "forms"("id") ON DELETE SET NULL,
    "form_uid" text NOT NULL,
    "form_name" text NOT NULL,
    "form_version" integer NOT NULL,
    "source_path" text NOT NULL DEFAULT '/',
    "source_title" text,
    "idem_key" text NOT NULL,
    -- [{ key, label, type, value, display, sensitive?, consentText? }]: labels as they were at submit time
    "data" jsonb NOT NULL,
    "visitor_email" text,
    "is_read" boolean NOT NULL DEFAULT false,
    "is_spam" boolean NOT NULL DEFAULT false,
    "spam_reason" text,
    "handled_at" timestamptz,
    "handled_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
    "note" text,
    "ip_hash" text,
    "user_agent" text,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "ich_form_submissions_idem" UNIQUE ("form_id", "idem_key")
  );
  CREATE INDEX IF NOT EXISTS "ich_form_submissions_form_idx" ON "ich_form_submissions" ("form_id", "created_at" DESC);
  CREATE INDEX IF NOT EXISTS "ich_form_submissions_created_idx" ON "ich_form_submissions" ("created_at" DESC);

  CREATE TABLE IF NOT EXISTS "ich_form_files" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "submission_id" bigint NOT NULL REFERENCES "ich_form_submissions"("id") ON DELETE CASCADE,
    "field_key" text NOT NULL,
    "original_name" text NOT NULL,
    "mime_kind" text NOT NULL,
    "size_bytes" integer NOT NULL,
    "storage" text NOT NULL UNIQUE,
    "created_at" timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS "ich_form_files_submission_idx" ON "ich_form_files" ("submission_id");

  -- Newsletter: separate from enquiries and from CMS users. One row per email and list.
  CREATE TABLE IF NOT EXISTS "ich_newsletter_subscriptions" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "email" text NOT NULL,
    "email_norm" text NOT NULL,
    "list" text NOT NULL,
    "status" text NOT NULL CHECK ("status" IN ('new', 'pending', 'active', 'unsubscribed')),
    "first_name" text,
    "consent_text" text,
    "consent_version" text,
    "consented_at" timestamptz,
    "source_form_id" integer REFERENCES "forms"("id") ON DELETE SET NULL,
    "source_form_name" text,
    "source_path" text,
    "confirm_token_hash" text UNIQUE,
    "confirm_expires_at" timestamptz,
    "confirmed_at" timestamptz,
    "unsubscribed_at" timestamptz,
    "last_idem" text,
    "ip_hash" text,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "ich_newsletter_unique" UNIQUE ("email_norm", "list")
  );

  -- Durable email queue. 'accepted' = taken by the SMTP server (not proof of inbox delivery).
  CREATE TABLE IF NOT EXISTS "ich_form_jobs" (
    "id" bigserial PRIMARY KEY,
    "kind" text NOT NULL CHECK ("kind" IN ('notification', 'acknowledgement', 'newsletter_confirm', 'newsletter_welcome', 'test')),
    "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'sending', 'accepted', 'failed', 'skipped')),
    "submission_id" bigint REFERENCES "ich_form_submissions"("id") ON DELETE CASCADE,
    "subscription_id" uuid REFERENCES "ich_newsletter_subscriptions"("id") ON DELETE CASCADE,
    "mail" jsonb,
    "clear_on_send" boolean NOT NULL DEFAULT false,
    "attempts" integer NOT NULL DEFAULT 0,
    "max_attempts" integer NOT NULL DEFAULT 6,
    "next_attempt_at" timestamptz NOT NULL DEFAULT now(),
    "locked_until" timestamptz,
    "last_error" text,
    "provider_response" text,
    "provider_message_id" text,
    "accepted_at" timestamptz,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS "ich_form_jobs_due_idx" ON "ich_form_jobs" ("status", "next_attempt_at");
  CREATE INDEX IF NOT EXISTS "ich_form_jobs_submission_idx" ON "ich_form_jobs" ("submission_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "ich_form_jobs";
  DROP TABLE IF EXISTS "ich_newsletter_subscriptions";
  DROP TABLE IF EXISTS "ich_form_files";
  DROP TABLE IF EXISTS "ich_form_submissions";
  DROP TABLE IF EXISTS "ich_form_versions";
  `)
}
