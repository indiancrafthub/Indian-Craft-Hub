import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Hand-written: the business name typed at Super Admin registration, applied once the email is verified. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "ich_auth_registrations" ADD COLUMN IF NOT EXISTS "business_name" varchar(80);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "ich_auth_registrations" DROP COLUMN IF EXISTS "business_name";`)
}
