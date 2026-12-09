import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** AI assistant: spend ledger (reservations → settled / refunded) and proposals (preview → apply → undo). */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "ich_ai_usage" (
    "id" bigserial PRIMARY KEY,
    "user_id" integer NOT NULL,
    "feature" text NOT NULL,
    "model" text NOT NULL,
    "status" text NOT NULL DEFAULT 'reserved' CHECK ("status" IN ('reserved', 'settled', 'refunded')),
    "reserved_usd" numeric(12, 6) NOT NULL,
    "cost_usd" numeric(12, 6) NOT NULL DEFAULT 0,
    "input_tokens" integer,
    "output_tokens" integer,
    "error" text,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "settled_at" timestamptz
  );
  CREATE INDEX IF NOT EXISTS "ich_ai_usage_month" ON "ich_ai_usage" ("created_at");
  CREATE INDEX IF NOT EXISTS "ich_ai_usage_user" ON "ich_ai_usage" ("user_id", "created_at");
  CREATE TABLE IF NOT EXISTS "ich_ai_proposals" (
    "id" bigserial PRIMARY KEY,
    "user_id" integer NOT NULL,
    "feature" text NOT NULL,
    "collection" text,
    "doc_id" integer,
    "before" jsonb,
    "after" jsonb,
    "notes" jsonb,
    "status" text NOT NULL DEFAULT 'proposed' CHECK ("status" IN ('proposed', 'applied', 'undone', 'discarded')),
    "usage_id" bigint,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "applied_at" timestamptz,
    "undone_at" timestamptz
  );
  CREATE INDEX IF NOT EXISTS "ich_ai_proposals_doc" ON "ich_ai_proposals" ("collection", "doc_id", "created_at" DESC);
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP TABLE IF EXISTS "ich_ai_proposals"; DROP TABLE IF EXISTS "ich_ai_usage";`)
}
