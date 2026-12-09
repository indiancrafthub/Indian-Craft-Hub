import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_analytics_settings_ga4_mode" AS ENUM('off', 'direct', 'gtm');
  CREATE TYPE "public"."enum_analytics_settings_meta_mode" AS ENUM('off', 'direct', 'gtm');
  CREATE TABLE "analytics_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"ga4_mode" "enum_analytics_settings_ga4_mode" DEFAULT 'off',
  	"ga4_measurement_id" varchar,
  	"ga4_property_id" varchar,
  	"ga4_status_tag_detected_at" timestamp(3) with time zone,
  	"ga4_status_report_access_at" timestamp(3) with time zone,
  	"ga4_status_last_test_at" timestamp(3) with time zone,
  	"ga4_status_last_error" varchar,
  	"gtm_container_id" varchar,
  	"gtm_status_tag_detected_at" timestamp(3) with time zone,
  	"gtm_status_report_access_at" timestamp(3) with time zone,
  	"gtm_status_last_test_at" timestamp(3) with time zone,
  	"gtm_status_last_error" varchar,
  	"meta_mode" "enum_analytics_settings_meta_mode" DEFAULT 'off',
  	"meta_pixel_id" varchar,
  	"meta_status_tag_detected_at" timestamp(3) with time zone,
  	"meta_status_report_access_at" timestamp(3) with time zone,
  	"meta_status_last_test_at" timestamp(3) with time zone,
  	"meta_status_last_error" varchar,
  	"bing_verification" varchar,
  	"consent_message" varchar DEFAULT 'We use optional cookies to understand how the site is used (analytics) and to measure our ads (advertising). You can change this at any time.',
  	"consent_privacy_url" varchar DEFAULT '/privacy',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "analytics_settings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  
  ALTER TABLE "analytics_settings_rels" ADD CONSTRAINT "analytics_settings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."analytics_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "analytics_settings_rels" ADD CONSTRAINT "analytics_settings_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "analytics_settings_rels_order_idx" ON "analytics_settings_rels" USING btree ("order");
  CREATE INDEX "analytics_settings_rels_parent_idx" ON "analytics_settings_rels" USING btree ("parent_id");
  CREATE INDEX "analytics_settings_rels_path_idx" ON "analytics_settings_rels" USING btree ("path");
  CREATE INDEX "analytics_settings_rels_users_id_idx" ON "analytics_settings_rels" USING btree ("users_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "analytics_settings" CASCADE;
  DROP TABLE "analytics_settings_rels" CASCADE;
  DROP TYPE "public"."enum_analytics_settings_ga4_mode";
  DROP TYPE "public"."enum_analytics_settings_meta_mode";`)
}
