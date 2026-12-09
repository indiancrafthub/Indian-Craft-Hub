import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "logo_height_website" numeric DEFAULT 40;
  ALTER TABLE "site_settings" ADD COLUMN "logo_height_admin" numeric DEFAULT 48;
  ALTER TABLE "site_settings" ADD COLUMN "logo_height_sign_in" numeric DEFAULT 44;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP COLUMN "logo_height_website";
  ALTER TABLE "site_settings" DROP COLUMN "logo_height_admin";
  ALTER TABLE "site_settings" DROP COLUMN "logo_height_sign_in";`)
}
