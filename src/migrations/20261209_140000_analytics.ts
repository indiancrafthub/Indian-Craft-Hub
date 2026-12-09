import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Analytics support tables (hand-written, outside Payload collections):
 * - ich_form_submissions.is_test: entries from local/staging or Mailpit, excluded from reports.
 * - ich_analytics_connections: one OAuth connection per provider; refresh token encrypted at rest.
 * - ich_analytics_reports: cached provider responses per site/provider/property/query (never invented).
 * - ich_analytics_jobs: queued, de-duplicated refresh/inspection jobs run by the worker.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "ich_form_submissions" ADD COLUMN IF NOT EXISTS "is_test" boolean NOT NULL DEFAULT false;
  CREATE TABLE IF NOT EXISTS "ich_analytics_connections" (
    "provider" text PRIMARY KEY CHECK ("provider" IN ('google')),
    "account_email" text,
    "scopes" text NOT NULL,
    "refresh_token_enc" text NOT NULL,
    "access_token_enc" text,
    "access_expires_at" timestamptz,
    "gsc_site" text,
    "ga4_property" text,
    "connected_by" integer,
    "connected_at" timestamptz NOT NULL DEFAULT now(),
    "last_sync_at" timestamptz,
    "last_error" text
  );
  CREATE TABLE IF NOT EXISTS "ich_analytics_reports" (
    "id" bigserial PRIMARY KEY,
    "site" text NOT NULL,
    "provider" text NOT NULL CHECK ("provider" IN ('gsc', 'ga4', 'crux', 'inspection', 'sitemaps')),
    "property" text NOT NULL,
    "query_key" text NOT NULL,
    "query" jsonb NOT NULL,
    "data" jsonb NOT NULL,
    "meta" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "fetched_at" timestamptz NOT NULL DEFAULT now(),
    "expires_at" timestamptz NOT NULL,
    UNIQUE ("site", "provider", "property", "query_key")
  );
  CREATE INDEX IF NOT EXISTS "ich_analytics_reports_expiry" ON "ich_analytics_reports" ("expires_at");
  CREATE TABLE IF NOT EXISTS "ich_analytics_jobs" (
    "id" bigserial PRIMARY KEY,
    "kind" text NOT NULL,
    "dedupe_key" text NOT NULL,
    "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "status" text NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'running', 'done', 'failed')),
    "attempts" integer NOT NULL DEFAULT 0,
    "error" text,
    "requested_by" integer,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "started_at" timestamptz,
    "finished_at" timestamptz
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "ich_analytics_jobs_active" ON "ich_analytics_jobs" ("dedupe_key") WHERE "status" IN ('queued', 'running');
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "ich_analytics_jobs";
  DROP TABLE IF EXISTS "ich_analytics_reports";
  DROP TABLE IF EXISTS "ich_analytics_connections";
  ALTER TABLE "ich_form_submissions" DROP COLUMN IF EXISTS "is_test";
  `)
}
