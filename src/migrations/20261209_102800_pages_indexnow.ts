import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Hand-written: IndexNow notification queue (optional feature, off by default). One pending row
 * per URL (deduplicated); the worker sends due rows in batches and retries temporary failures.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "ich_indexnow_queue" (
    "id" bigserial PRIMARY KEY,
    "url" text NOT NULL,
    "action" text NOT NULL CHECK ("action" IN ('updated', 'deleted')),
    "status" text NOT NULL CHECK ("status" IN ('pending', 'sending', 'accepted', 'failed', 'skipped')),
    "attempts" integer NOT NULL DEFAULT 0,
    "next_at" timestamptz NOT NULL DEFAULT now(),
    "last_code" integer,
    "last_error" text,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "sent_at" timestamptz
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "ich_indexnow_pending_url" ON "ich_indexnow_queue" ("url") WHERE "status" = 'pending';
  CREATE INDEX IF NOT EXISTS "ich_indexnow_due" ON "ich_indexnow_queue" ("next_at") WHERE "status" = 'pending';
  CREATE INDEX IF NOT EXISTS "ich_indexnow_url" ON "ich_indexnow_queue" ("url", "id" DESC);
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP TABLE IF EXISTS "ich_indexnow_queue";`)
}
