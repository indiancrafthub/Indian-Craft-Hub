import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_settings_color_mode" AS ENUM('logo', 'default');
  ALTER TABLE "site_settings" ALTER COLUMN "site_name" DROP DEFAULT;
  ALTER TABLE "site_settings" ALTER COLUMN "tagline" DROP DEFAULT;
  ALTER TABLE "site_settings" ALTER COLUMN "default_meta_description" DROP DEFAULT;
  ALTER TABLE "media" ADD COLUMN "palette" jsonb;
  ALTER TABLE "media" ADD COLUMN "sizes_logo_url" varchar;
  ALTER TABLE "media" ADD COLUMN "sizes_logo_width" numeric;
  ALTER TABLE "media" ADD COLUMN "sizes_logo_height" numeric;
  ALTER TABLE "media" ADD COLUMN "sizes_logo_mime_type" varchar;
  ALTER TABLE "media" ADD COLUMN "sizes_logo_filesize" numeric;
  ALTER TABLE "media" ADD COLUMN "sizes_logo_filename" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "logo_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "color_mode" "enum_site_settings_color_mode" DEFAULT 'logo' NOT NULL;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_logo_id_media_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "media_sizes_logo_sizes_logo_filename_idx" ON "media" USING btree ("sizes_logo_filename");
  CREATE INDEX "site_settings_logo_idx" ON "site_settings" USING btree ("logo_id");`)
  // On an install nobody has registered on yet, drop the old placeholder brand text:
  // the business name now comes from the Super Admin's registration.
  await db.execute(sql`
    UPDATE "site_settings" SET "site_name" = '', "tagline" = NULL, "default_meta_description" = NULL
     WHERE NOT EXISTS (SELECT 1 FROM "users") AND "site_name" = 'Indian Craft Hub';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_logo_id_media_id_fk";
  
  DROP INDEX "media_sizes_logo_sizes_logo_filename_idx";
  DROP INDEX "site_settings_logo_idx";
  ALTER TABLE "site_settings" ALTER COLUMN "site_name" SET DEFAULT 'Indian Craft Hub';
  ALTER TABLE "site_settings" ALTER COLUMN "tagline" SET DEFAULT 'Stories of the hands, homes and histories behind India’s crafts';
  ALTER TABLE "site_settings" ALTER COLUMN "default_meta_description" SET DEFAULT 'Indian Craft Hub explores India’s living craft traditions: textiles, pottery, block printing, metalwork and the artisans who keep them alive.';
  ALTER TABLE "media" DROP COLUMN "palette";
  ALTER TABLE "media" DROP COLUMN "sizes_logo_url";
  ALTER TABLE "media" DROP COLUMN "sizes_logo_width";
  ALTER TABLE "media" DROP COLUMN "sizes_logo_height";
  ALTER TABLE "media" DROP COLUMN "sizes_logo_mime_type";
  ALTER TABLE "media" DROP COLUMN "sizes_logo_filesize";
  ALTER TABLE "media" DROP COLUMN "sizes_logo_filename";
  ALTER TABLE "site_settings" DROP COLUMN "logo_id";
  ALTER TABLE "site_settings" DROP COLUMN "color_mode";
  DROP TYPE "public"."enum_site_settings_color_mode";`)
}
