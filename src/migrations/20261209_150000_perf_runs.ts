import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Performance Centre: queued, de-duplicated lab tests (local Lighthouse or PageSpeed Insights) and their reports. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "ich_perf_runs" (
    "id" bigserial PRIMARY KEY,
    "path" text NOT NULL,
    "url" text NOT NULL,
    "device" text NOT NULL CHECK ("device" IN ('mobile', 'desktop')),
    "source" text NOT NULL CHECK ("source" IN ('local-lighthouse', 'pagespeed-insights')),
    "status" text NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'running', 'done', 'failed')),
    "trigger" text NOT NULL DEFAULT 'manual' CHECK ("trigger" IN ('manual', 'scheduled', 'cli')),
    "note" text,
    "requested_by" integer,
    "report" jsonb,
    "artifacts" jsonb,
    "error" text,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "started_at" timestamptz,
    "finished_at" timestamptz
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "ich_perf_runs_active" ON "ich_perf_runs" ("path", "device", "source") WHERE "status" IN ('queued', 'running');
  CREATE INDEX IF NOT EXISTS "ich_perf_runs_path" ON "ich_perf_runs" ("path", "created_at" DESC);
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP TABLE IF EXISTS "ich_perf_runs";`)
}
