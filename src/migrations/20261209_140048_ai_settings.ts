import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_ai_settings_features" AS ENUM('seo_meta', 'post_excerpt', 'page_outline', 'form_copy', 'media_alt', 'analytics_summary');
  CREATE TYPE "public"."enum_ai_settings_roles" AS ENUM('owner', 'admin', 'editor', 'author', 'seo_helper');
  CREATE TYPE "public"."enum_ai_settings_model" AS ENUM('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5');
  CREATE TYPE "public"."enum_ai_settings_effort" AS ENUM('low', 'medium', 'high');
  CREATE TABLE "ai_settings_features" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_ai_settings_features",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "ai_settings_roles" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_ai_settings_roles",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "ai_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"enabled" boolean DEFAULT false,
  	"model" "enum_ai_settings_model" DEFAULT 'claude-opus-5-5',
  	"effort" "enum_ai_settings_effort" DEFAULT 'medium',
  	"monthly_budget_usd" numeric DEFAULT 10 NOT NULL,
  	"per_user_daily" numeric DEFAULT 30 NOT NULL,
  	"per_user_per_minute" numeric DEFAULT 4 NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "ai_settings_features" ADD CONSTRAINT "ai_settings_features_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."ai_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "ai_settings_roles" ADD CONSTRAINT "ai_settings_roles_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."ai_settings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "ai_settings_features_order_idx" ON "ai_settings_features" USING btree ("order");
  CREATE INDEX "ai_settings_features_parent_idx" ON "ai_settings_features" USING btree ("parent_id");
  CREATE INDEX "ai_settings_roles_order_idx" ON "ai_settings_roles" USING btree ("order");
  CREATE INDEX "ai_settings_roles_parent_idx" ON "ai_settings_roles" USING btree ("parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "ai_settings_features" CASCADE;
  DROP TABLE "ai_settings_roles" CASCADE;
  DROP TABLE "ai_settings" CASCADE;
  DROP TYPE "public"."enum_ai_settings_features";
  DROP TYPE "public"."enum_ai_settings_roles";
  DROP TYPE "public"."enum_ai_settings_model";
  DROP TYPE "public"."enum_ai_settings_effort";`)
}
