import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Runs after seo_social_schema (a separate transaction, so the new 'inherit' enum values are
 * committed). Pages: values that were only ever the old default become "inherit" (same effective
 * result, now follows the site default). Posts: the legacy noindex checkbox becomes the new
 * Indexing select, so no post changes its indexing.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_index" SET DEFAULT 'inherit';
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_follow" SET DEFAULT 'inherit';
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_index" SET DEFAULT 'inherit';
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_follow" SET DEFAULT 'inherit';
  UPDATE "pages" SET "seo_robots_index" = 'inherit' WHERE "seo_robots_index" = 'index' OR "seo_robots_index" IS NULL;
  UPDATE "pages" SET "seo_robots_follow" = 'inherit' WHERE "seo_robots_follow" = 'follow' OR "seo_robots_follow" IS NULL;
  UPDATE "posts" SET "seo_robots_index" = CASE WHEN "seo_noindex" IS TRUE THEN 'noindex'::"enum_posts_seo_robots_index" ELSE 'inherit'::"enum_posts_seo_robots_index" END;
  UPDATE "_posts_v" SET "version_seo_robots_index" = 'noindex' WHERE "version_seo_noindex" IS TRUE;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "posts" SET "seo_noindex" = ("seo_robots_index" = 'noindex');
  UPDATE "pages" SET "seo_robots_index" = 'index' WHERE "seo_robots_index" = 'inherit';
  UPDATE "pages" SET "seo_robots_follow" = 'follow' WHERE "seo_robots_follow" = 'inherit';
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_index" SET DEFAULT 'index';
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_follow" SET DEFAULT 'follow';
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_index" SET DEFAULT 'index';
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_follow" SET DEFAULT 'follow';
  `)
}
