import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_settings_default_role" AS ENUM('author', 'editor', 'seo_helper', 'admin');
  CREATE TYPE "public"."enum_site_settings_language" AS ENUM('en-IN', 'en-US', 'en-GB', 'hi-IN');
  CREATE TYPE "public"."enum_site_settings_timezone" AS ENUM('Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Kathmandu', 'Asia/Dhaka', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles');
  CREATE TYPE "public"."enum_site_settings_date_format" AS ENUM('long-in', 'long', 'iso', 'us', 'eu', 'dot');
  CREATE TYPE "public"."enum_site_settings_time_format" AS ENUM('12', '12u', '24');
  CREATE TYPE "public"."enum_site_settings_week_starts_on" AS ENUM('0', '1', '2', '3', '4', '5', '6');
  ALTER TABLE "site_settings" ADD COLUMN "admin_email" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "default_role" "enum_site_settings_default_role" DEFAULT 'author' NOT NULL;
  ALTER TABLE "site_settings" ADD COLUMN "site_icon_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "language" "enum_site_settings_language" DEFAULT 'en-IN' NOT NULL;
  ALTER TABLE "site_settings" ADD COLUMN "timezone" "enum_site_settings_timezone" DEFAULT 'Asia/Kolkata' NOT NULL;
  ALTER TABLE "site_settings" ADD COLUMN "date_format" "enum_site_settings_date_format" DEFAULT 'long-in' NOT NULL;
  ALTER TABLE "site_settings" ADD COLUMN "time_format" "enum_site_settings_time_format" DEFAULT '12' NOT NULL;
  ALTER TABLE "site_settings" ADD COLUMN "week_starts_on" "enum_site_settings_week_starts_on" DEFAULT '1' NOT NULL;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_site_icon_id_media_id_fk" FOREIGN KEY ("site_icon_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "site_settings_site_icon_idx" ON "site_settings" USING btree ("site_icon_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_site_icon_id_media_id_fk";
  
  DROP INDEX "site_settings_site_icon_idx";
  ALTER TABLE "site_settings" DROP COLUMN "admin_email";
  ALTER TABLE "site_settings" DROP COLUMN "default_role";
  ALTER TABLE "site_settings" DROP COLUMN "site_icon_id";
  ALTER TABLE "site_settings" DROP COLUMN "language";
  ALTER TABLE "site_settings" DROP COLUMN "timezone";
  ALTER TABLE "site_settings" DROP COLUMN "date_format";
  ALTER TABLE "site_settings" DROP COLUMN "time_format";
  ALTER TABLE "site_settings" DROP COLUMN "week_starts_on";
  DROP TYPE "public"."enum_site_settings_default_role";
  DROP TYPE "public"."enum_site_settings_language";
  DROP TYPE "public"."enum_site_settings_timezone";
  DROP TYPE "public"."enum_site_settings_date_format";
  DROP TYPE "public"."enum_site_settings_time_format";
  DROP TYPE "public"."enum_site_settings_week_starts_on";`)
}
