import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_analytics_settings_perf_schedule" AS ENUM('off', 'weekly');
  ALTER TABLE "analytics_settings" ADD COLUMN "perf_schedule" "enum_analytics_settings_perf_schedule" DEFAULT 'off';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "analytics_settings" DROP COLUMN "perf_schedule";
  DROP TYPE "public"."enum_analytics_settings_perf_schedule";`)
}
