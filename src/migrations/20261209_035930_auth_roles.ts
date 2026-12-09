import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_posts_review_status" AS ENUM('draft', 'in_review', 'changes_requested', 'approved');
  CREATE TYPE "public"."enum__posts_v_version_review_status" AS ENUM('draft', 'in_review', 'changes_requested', 'approved');
  CREATE TYPE "public"."enum_seo_suggestions_proposed_noindex" AS ENUM('no_change', 'index', 'noindex');
  CREATE TYPE "public"."enum_seo_suggestions_status" AS ENUM('pending', 'approved', 'rejected');
  CREATE TYPE "public"."enum_users_status" AS ENUM('pending_mfa', 'active', 'disabled');
  CREATE TYPE "public"."enum_audit_logs_outcome" AS ENUM('success', 'failure', 'info');
  ALTER TYPE "public"."enum_users_role" ADD VALUE 'owner' BEFORE 'admin';
  ALTER TYPE "public"."enum_users_role" ADD VALUE 'author';
  ALTER TYPE "public"."enum_users_role" ADD VALUE 'seo_helper';
  CREATE TABLE "seo_suggestions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"post_id" integer NOT NULL,
  	"proposed_meta_title" varchar,
  	"proposed_meta_description" varchar,
  	"proposed_noindex" "enum_seo_suggestions_proposed_noindex" DEFAULT 'no_change',
  	"proposed_canonical_url" varchar,
  	"note" varchar,
  	"status" "enum_seo_suggestions_status" DEFAULT 'pending' NOT NULL,
  	"suggested_by_id" integer,
  	"reviewed_by_id" integer,
  	"reviewed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "audit_logs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"event" varchar NOT NULL,
  	"outcome" "enum_audit_logs_outcome" NOT NULL,
  	"actor_id" integer,
  	"subject_user_id" integer,
  	"email" varchar,
  	"ip" varchar,
  	"user_agent" varchar,
  	"details" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  -- role DEFAULT 'author' is set in 20261209_040000_auth_tables (a new enum value can't be used in the same transaction)
  ALTER TABLE "posts" ADD COLUMN "review_status" "enum_posts_review_status" DEFAULT 'draft';
  ALTER TABLE "posts" ADD COLUMN "seo_noindex" boolean DEFAULT false;
  ALTER TABLE "posts" ADD COLUMN "seo_canonical_url" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_review_status" "enum__posts_v_version_review_status" DEFAULT 'draft';
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_noindex" boolean DEFAULT false;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_canonical_url" varchar;
  ALTER TABLE "users" ADD COLUMN "email" varchar NOT NULL;
  ALTER TABLE "users" ADD COLUMN "mobile" varchar;
  ALTER TABLE "users" ADD COLUMN "mobile_verified" boolean DEFAULT false;
  ALTER TABLE "users" ADD COLUMN "status" "enum_users_status" DEFAULT 'pending_mfa' NOT NULL;
  ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "seo_suggestions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "audit_logs_id" integer;
  ALTER TABLE "seo_suggestions" ADD CONSTRAINT "seo_suggestions_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "seo_suggestions" ADD CONSTRAINT "seo_suggestions_suggested_by_id_users_id_fk" FOREIGN KEY ("suggested_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "seo_suggestions" ADD CONSTRAINT "seo_suggestions_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_subject_user_id_users_id_fk" FOREIGN KEY ("subject_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "seo_suggestions_post_idx" ON "seo_suggestions" USING btree ("post_id");
  CREATE INDEX "seo_suggestions_suggested_by_idx" ON "seo_suggestions" USING btree ("suggested_by_id");
  CREATE INDEX "seo_suggestions_reviewed_by_idx" ON "seo_suggestions" USING btree ("reviewed_by_id");
  CREATE INDEX "seo_suggestions_updated_at_idx" ON "seo_suggestions" USING btree ("updated_at");
  CREATE INDEX "seo_suggestions_created_at_idx" ON "seo_suggestions" USING btree ("created_at");
  CREATE INDEX "audit_logs_event_idx" ON "audit_logs" USING btree ("event");
  CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_id");
  CREATE INDEX "audit_logs_subject_user_idx" ON "audit_logs" USING btree ("subject_user_id");
  CREATE INDEX "audit_logs_email_idx" ON "audit_logs" USING btree ("email");
  CREATE INDEX "audit_logs_updated_at_idx" ON "audit_logs" USING btree ("updated_at");
  CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_seo_suggestions_fk" FOREIGN KEY ("seo_suggestions_id") REFERENCES "public"."seo_suggestions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_audit_logs_fk" FOREIGN KEY ("audit_logs_id") REFERENCES "public"."audit_logs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");
  CREATE INDEX "payload_locked_documents_rels_seo_suggestions_id_idx" ON "payload_locked_documents_rels" USING btree ("seo_suggestions_id");
  CREATE INDEX "payload_locked_documents_rels_audit_logs_id_idx" ON "payload_locked_documents_rels" USING btree ("audit_logs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "seo_suggestions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "audit_logs" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "seo_suggestions" CASCADE;
  DROP TABLE "audit_logs" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_seo_suggestions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_audit_logs_fk";
  
  ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE text;
  ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'admin'::text;
  DROP TYPE "public"."enum_users_role";
  CREATE TYPE "public"."enum_users_role" AS ENUM('admin', 'editor');
  ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'admin'::"public"."enum_users_role";
  ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE "public"."enum_users_role" USING "role"::"public"."enum_users_role";
  DROP INDEX "users_email_idx";
  DROP INDEX "payload_locked_documents_rels_seo_suggestions_id_idx";
  DROP INDEX "payload_locked_documents_rels_audit_logs_id_idx";
  ALTER TABLE "posts" DROP COLUMN "review_status";
  ALTER TABLE "posts" DROP COLUMN "seo_noindex";
  ALTER TABLE "posts" DROP COLUMN "seo_canonical_url";
  ALTER TABLE "_posts_v" DROP COLUMN "version_review_status";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_noindex";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_canonical_url";
  ALTER TABLE "users" DROP COLUMN "email";
  ALTER TABLE "users" DROP COLUMN "mobile";
  ALTER TABLE "users" DROP COLUMN "mobile_verified";
  ALTER TABLE "users" DROP COLUMN "status";
  ALTER TABLE "users" DROP COLUMN "email_verified_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "seo_suggestions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "audit_logs_id";
  DROP TYPE "public"."enum_posts_review_status";
  DROP TYPE "public"."enum__posts_v_version_review_status";
  DROP TYPE "public"."enum_seo_suggestions_proposed_noindex";
  DROP TYPE "public"."enum_seo_suggestions_status";
  DROP TYPE "public"."enum_users_status";
  DROP TYPE "public"."enum_audit_logs_outcome";`)
}
