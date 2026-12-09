import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pages_seo_og_type" AS ENUM('', 'website', 'article');
  CREATE TYPE "public"."enum_pages_seo_twitter_card" AS ENUM('', 'summary', 'summary_large_image');
  CREATE TYPE "public"."enum_pages_page_schema_type" AS ENUM('', 'WebPage', 'AboutPage', 'ContactPage', 'CollectionPage', 'FAQPage');
  CREATE TYPE "public"."enum_pages_page_schema_item_type" AS ENUM('', 'Product', 'Course', 'Book', 'Event', 'Recipe', 'SoftwareApplication');
  CREATE TYPE "public"."enum__pages_v_version_seo_og_type" AS ENUM('', 'website', 'article');
  CREATE TYPE "public"."enum__pages_v_version_seo_twitter_card" AS ENUM('', 'summary', 'summary_large_image');
  CREATE TYPE "public"."enum__pages_v_version_page_schema_type" AS ENUM('', 'WebPage', 'AboutPage', 'ContactPage', 'CollectionPage', 'FAQPage');
  CREATE TYPE "public"."enum__pages_v_version_page_schema_item_type" AS ENUM('', 'Product', 'Course', 'Book', 'Event', 'Recipe', 'SoftwareApplication');
  CREATE TYPE "public"."enum_posts_seo_og_type" AS ENUM('', 'website', 'article');
  CREATE TYPE "public"."enum_posts_seo_twitter_card" AS ENUM('', 'summary', 'summary_large_image');
  CREATE TYPE "public"."enum_posts_seo_robots_index" AS ENUM('inherit', 'index', 'noindex');
  CREATE TYPE "public"."enum_posts_seo_robots_follow" AS ENUM('inherit', 'follow', 'nofollow');
  CREATE TYPE "public"."enum_posts_page_schema_type" AS ENUM('', 'WebPage', 'AboutPage', 'ContactPage', 'CollectionPage', 'FAQPage');
  CREATE TYPE "public"."enum_posts_page_schema_item_type" AS ENUM('', 'Product', 'Course', 'Book', 'Event', 'Recipe', 'SoftwareApplication');
  CREATE TYPE "public"."enum__posts_v_version_seo_og_type" AS ENUM('', 'website', 'article');
  CREATE TYPE "public"."enum__posts_v_version_seo_twitter_card" AS ENUM('', 'summary', 'summary_large_image');
  CREATE TYPE "public"."enum__posts_v_version_seo_robots_index" AS ENUM('inherit', 'index', 'noindex');
  CREATE TYPE "public"."enum__posts_v_version_seo_robots_follow" AS ENUM('inherit', 'follow', 'nofollow');
  CREATE TYPE "public"."enum__posts_v_version_page_schema_type" AS ENUM('', 'WebPage', 'AboutPage', 'ContactPage', 'CollectionPage', 'FAQPage');
  CREATE TYPE "public"."enum__posts_v_version_page_schema_item_type" AS ENUM('', 'Product', 'Course', 'Book', 'Event', 'Recipe', 'SoftwareApplication');
  CREATE TYPE "public"."enum_seo_suggestions_proposed_follow" AS ENUM('no_change', 'inherit', 'follow', 'nofollow');
  CREATE TYPE "public"."enum_seo_settings_defaults_indexing" AS ENUM('index', 'noindex');
  CREATE TYPE "public"."enum_seo_settings_defaults_following" AS ENUM('follow', 'nofollow');
  CREATE TYPE "public"."enum_seo_settings_defaults_twitter_card" AS ENUM('summary', 'summary_large_image');
  ALTER TYPE "public"."enum_pages_seo_robots_index" ADD VALUE 'inherit' BEFORE 'index';
  ALTER TYPE "public"."enum_pages_seo_robots_follow" ADD VALUE 'inherit' BEFORE 'follow';
  ALTER TYPE "public"."enum__pages_v_version_seo_robots_index" ADD VALUE 'inherit' BEFORE 'index';
  ALTER TYPE "public"."enum__pages_v_version_seo_robots_follow" ADD VALUE 'inherit' BEFORE 'follow';
  ALTER TYPE "public"."enum_seo_suggestions_proposed_noindex" ADD VALUE 'inherit' BEFORE 'index';
  CREATE TABLE "pages_seo_og_images" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"alt" varchar
  );
  
  CREATE TABLE "_pages_v_version_seo_og_images" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"alt" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "posts_seo_og_images" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"alt" varchar
  );
  
  CREATE TABLE "_posts_v_version_seo_og_images" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"alt" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "seo_suggestions" ALTER COLUMN "post_id" DROP NOT NULL;
  ALTER TABLE "pages" ADD COLUMN "seo_og_type" "enum_pages_seo_og_type";
  ALTER TABLE "pages" ADD COLUMN "seo_og_site_name" varchar;
  ALTER TABLE "pages" ADD COLUMN "seo_twitter_card" "enum_pages_seo_twitter_card";
  ALTER TABLE "pages" ADD COLUMN "seo_twitter_title" varchar;
  ALTER TABLE "pages" ADD COLUMN "seo_twitter_description" varchar;
  ALTER TABLE "pages" ADD COLUMN "seo_twitter_image_id" integer;
  ALTER TABLE "pages" ADD COLUMN "seo_twitter_image_alt" varchar;
  ALTER TABLE "pages" ADD COLUMN "seo_proposal" jsonb;
  ALTER TABLE "pages" ADD COLUMN "page_schema_type" "enum_pages_page_schema_type";
  ALTER TABLE "pages" ADD COLUMN "page_schema_name" varchar;
  ALTER TABLE "pages" ADD COLUMN "page_schema_item_type" "enum_pages_page_schema_item_type";
  ALTER TABLE "pages" ADD COLUMN "page_schema_rating_value" numeric;
  ALTER TABLE "pages" ADD COLUMN "page_schema_best_rating" numeric DEFAULT 5;
  ALTER TABLE "pages" ADD COLUMN "page_schema_worst_rating" numeric DEFAULT 1;
  ALTER TABLE "pages" ADD COLUMN "page_schema_rating_count" numeric;
  ALTER TABLE "pages" ADD COLUMN "page_schema_review_count" numeric;
  ALTER TABLE "pages" ADD COLUMN "page_schema_ratings_visible" boolean DEFAULT false;
  ALTER TABLE "pages" ADD COLUMN "page_schema_rating_source" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_og_type" "enum__pages_v_version_seo_og_type";
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_og_site_name" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_twitter_card" "enum__pages_v_version_seo_twitter_card";
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_twitter_title" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_twitter_description" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_twitter_image_id" integer;
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_twitter_image_alt" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_proposal" jsonb;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_type" "enum__pages_v_version_page_schema_type";
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_name" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_item_type" "enum__pages_v_version_page_schema_item_type";
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_rating_value" numeric;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_best_rating" numeric DEFAULT 5;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_worst_rating" numeric DEFAULT 1;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_rating_count" numeric;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_review_count" numeric;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_ratings_visible" boolean DEFAULT false;
  ALTER TABLE "_pages_v" ADD COLUMN "version_page_schema_rating_source" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_focus_phrase" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_pillar" boolean DEFAULT false;
  ALTER TABLE "posts" ADD COLUMN "seo_og_title" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_og_description" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_og_type" "enum_posts_seo_og_type";
  ALTER TABLE "posts" ADD COLUMN "seo_og_site_name" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_twitter_card" "enum_posts_seo_twitter_card";
  ALTER TABLE "posts" ADD COLUMN "seo_twitter_title" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_twitter_description" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_twitter_image_id" integer;
  ALTER TABLE "posts" ADD COLUMN "seo_twitter_image_alt" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_breadcrumb_title" varchar;
  ALTER TABLE "posts" ADD COLUMN "seo_robots_index" "enum_posts_seo_robots_index" DEFAULT 'inherit';
  ALTER TABLE "posts" ADD COLUMN "seo_robots_follow" "enum_posts_seo_robots_follow" DEFAULT 'inherit';
  ALTER TABLE "posts" ADD COLUMN "seo_in_sitemap" boolean DEFAULT true;
  ALTER TABLE "posts" ADD COLUMN "seo_proposal" jsonb;
  ALTER TABLE "posts" ADD COLUMN "page_schema_type" "enum_posts_page_schema_type";
  ALTER TABLE "posts" ADD COLUMN "page_schema_name" varchar;
  ALTER TABLE "posts" ADD COLUMN "page_schema_item_type" "enum_posts_page_schema_item_type";
  ALTER TABLE "posts" ADD COLUMN "page_schema_rating_value" numeric;
  ALTER TABLE "posts" ADD COLUMN "page_schema_best_rating" numeric DEFAULT 5;
  ALTER TABLE "posts" ADD COLUMN "page_schema_worst_rating" numeric DEFAULT 1;
  ALTER TABLE "posts" ADD COLUMN "page_schema_rating_count" numeric;
  ALTER TABLE "posts" ADD COLUMN "page_schema_review_count" numeric;
  ALTER TABLE "posts" ADD COLUMN "page_schema_ratings_visible" boolean DEFAULT false;
  ALTER TABLE "posts" ADD COLUMN "page_schema_rating_source" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_focus_phrase" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_pillar" boolean DEFAULT false;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_og_title" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_og_description" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_og_type" "enum__posts_v_version_seo_og_type";
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_og_site_name" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_twitter_card" "enum__posts_v_version_seo_twitter_card";
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_twitter_title" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_twitter_description" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_twitter_image_id" integer;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_twitter_image_alt" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_breadcrumb_title" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_robots_index" "enum__posts_v_version_seo_robots_index" DEFAULT 'inherit';
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_robots_follow" "enum__posts_v_version_seo_robots_follow" DEFAULT 'inherit';
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_in_sitemap" boolean DEFAULT true;
  ALTER TABLE "_posts_v" ADD COLUMN "version_seo_proposal" jsonb;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_type" "enum__posts_v_version_page_schema_type";
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_name" varchar;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_item_type" "enum__posts_v_version_page_schema_item_type";
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_rating_value" numeric;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_best_rating" numeric DEFAULT 5;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_worst_rating" numeric DEFAULT 1;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_rating_count" numeric;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_review_count" numeric;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_ratings_visible" boolean DEFAULT false;
  ALTER TABLE "_posts_v" ADD COLUMN "version_page_schema_rating_source" varchar;
  ALTER TABLE "seo_suggestions" ADD COLUMN "page_id" integer;
  ALTER TABLE "seo_suggestions" ADD COLUMN "proposed_follow" "enum_seo_suggestions_proposed_follow" DEFAULT 'no_change';
  ALTER TABLE "seo_settings" ADD COLUMN "defaults_indexing" "enum_seo_settings_defaults_indexing" DEFAULT 'index';
  ALTER TABLE "seo_settings" ADD COLUMN "defaults_following" "enum_seo_settings_defaults_following" DEFAULT 'follow';
  ALTER TABLE "seo_settings" ADD COLUMN "defaults_twitter_card" "enum_seo_settings_defaults_twitter_card" DEFAULT 'summary_large_image';
  ALTER TABLE "seo_settings" ADD COLUMN "defaults_twitter_site" varchar;
  ALTER TABLE "seo_settings" ADD COLUMN "defaults_share_image_id" integer;
  ALTER TABLE "pages_seo_og_images" ADD CONSTRAINT "pages_seo_og_images_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_seo_og_images" ADD CONSTRAINT "pages_seo_og_images_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_version_seo_og_images" ADD CONSTRAINT "_pages_v_version_seo_og_images_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_version_seo_og_images" ADD CONSTRAINT "_pages_v_version_seo_og_images_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "posts_seo_og_images" ADD CONSTRAINT "posts_seo_og_images_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "posts_seo_og_images" ADD CONSTRAINT "posts_seo_og_images_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_posts_v_version_seo_og_images" ADD CONSTRAINT "_posts_v_version_seo_og_images_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_posts_v_version_seo_og_images" ADD CONSTRAINT "_posts_v_version_seo_og_images_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_posts_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_seo_og_images_order_idx" ON "pages_seo_og_images" USING btree ("_order");
  CREATE INDEX "pages_seo_og_images_parent_id_idx" ON "pages_seo_og_images" USING btree ("_parent_id");
  CREATE INDEX "pages_seo_og_images_image_idx" ON "pages_seo_og_images" USING btree ("image_id");
  CREATE INDEX "_pages_v_version_seo_og_images_order_idx" ON "_pages_v_version_seo_og_images" USING btree ("_order");
  CREATE INDEX "_pages_v_version_seo_og_images_parent_id_idx" ON "_pages_v_version_seo_og_images" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_version_seo_og_images_image_idx" ON "_pages_v_version_seo_og_images" USING btree ("image_id");
  CREATE INDEX "posts_seo_og_images_order_idx" ON "posts_seo_og_images" USING btree ("_order");
  CREATE INDEX "posts_seo_og_images_parent_id_idx" ON "posts_seo_og_images" USING btree ("_parent_id");
  CREATE INDEX "posts_seo_og_images_image_idx" ON "posts_seo_og_images" USING btree ("image_id");
  CREATE INDEX "_posts_v_version_seo_og_images_order_idx" ON "_posts_v_version_seo_og_images" USING btree ("_order");
  CREATE INDEX "_posts_v_version_seo_og_images_parent_id_idx" ON "_posts_v_version_seo_og_images" USING btree ("_parent_id");
  CREATE INDEX "_posts_v_version_seo_og_images_image_idx" ON "_posts_v_version_seo_og_images" USING btree ("image_id");
  ALTER TABLE "pages" ADD CONSTRAINT "pages_seo_twitter_image_id_media_id_fk" FOREIGN KEY ("seo_twitter_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_version_seo_twitter_image_id_media_id_fk" FOREIGN KEY ("version_seo_twitter_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "posts" ADD CONSTRAINT "posts_seo_twitter_image_id_media_id_fk" FOREIGN KEY ("seo_twitter_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_posts_v" ADD CONSTRAINT "_posts_v_version_seo_twitter_image_id_media_id_fk" FOREIGN KEY ("version_seo_twitter_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "seo_suggestions" ADD CONSTRAINT "seo_suggestions_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "seo_settings" ADD CONSTRAINT "seo_settings_defaults_share_image_id_media_id_fk" FOREIGN KEY ("defaults_share_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "pages_seo_seo_twitter_image_idx" ON "pages" USING btree ("seo_twitter_image_id");
  CREATE INDEX "_pages_v_version_seo_version_seo_twitter_image_idx" ON "_pages_v" USING btree ("version_seo_twitter_image_id");
  CREATE INDEX "posts_seo_seo_twitter_image_idx" ON "posts" USING btree ("seo_twitter_image_id");
  CREATE INDEX "_posts_v_version_seo_version_seo_twitter_image_idx" ON "_posts_v" USING btree ("version_seo_twitter_image_id");
  CREATE INDEX "seo_suggestions_page_idx" ON "seo_suggestions" USING btree ("page_id");
  CREATE INDEX "seo_settings_defaults_defaults_share_image_idx" ON "seo_settings" USING btree ("defaults_share_image_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_seo_og_images" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_version_seo_og_images" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "posts_seo_og_images" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_posts_v_version_seo_og_images" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "pages_seo_og_images" CASCADE;
  DROP TABLE "_pages_v_version_seo_og_images" CASCADE;
  DROP TABLE "posts_seo_og_images" CASCADE;
  DROP TABLE "_posts_v_version_seo_og_images" CASCADE;
  ALTER TABLE "pages" DROP CONSTRAINT "pages_seo_twitter_image_id_media_id_fk";
  
  ALTER TABLE "_pages_v" DROP CONSTRAINT "_pages_v_version_seo_twitter_image_id_media_id_fk";
  
  ALTER TABLE "posts" DROP CONSTRAINT "posts_seo_twitter_image_id_media_id_fk";
  
  ALTER TABLE "_posts_v" DROP CONSTRAINT "_posts_v_version_seo_twitter_image_id_media_id_fk";
  
  ALTER TABLE "seo_suggestions" DROP CONSTRAINT "seo_suggestions_page_id_pages_id_fk";
  
  ALTER TABLE "seo_settings" DROP CONSTRAINT "seo_settings_defaults_share_image_id_media_id_fk";
  
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_index" SET DATA TYPE text;
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_index" SET DEFAULT 'index'::text;
  DROP TYPE "public"."enum_pages_seo_robots_index";
  CREATE TYPE "public"."enum_pages_seo_robots_index" AS ENUM('index', 'noindex');
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_index" SET DEFAULT 'index'::"public"."enum_pages_seo_robots_index";
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_index" SET DATA TYPE "public"."enum_pages_seo_robots_index" USING "seo_robots_index"::"public"."enum_pages_seo_robots_index";
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_follow" SET DATA TYPE text;
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_follow" SET DEFAULT 'follow'::text;
  DROP TYPE "public"."enum_pages_seo_robots_follow";
  CREATE TYPE "public"."enum_pages_seo_robots_follow" AS ENUM('follow', 'nofollow');
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_follow" SET DEFAULT 'follow'::"public"."enum_pages_seo_robots_follow";
  ALTER TABLE "pages" ALTER COLUMN "seo_robots_follow" SET DATA TYPE "public"."enum_pages_seo_robots_follow" USING "seo_robots_follow"::"public"."enum_pages_seo_robots_follow";
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_index" SET DATA TYPE text;
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_index" SET DEFAULT 'index'::text;
  DROP TYPE "public"."enum__pages_v_version_seo_robots_index";
  CREATE TYPE "public"."enum__pages_v_version_seo_robots_index" AS ENUM('index', 'noindex');
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_index" SET DEFAULT 'index'::"public"."enum__pages_v_version_seo_robots_index";
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_index" SET DATA TYPE "public"."enum__pages_v_version_seo_robots_index" USING "version_seo_robots_index"::"public"."enum__pages_v_version_seo_robots_index";
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_follow" SET DATA TYPE text;
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_follow" SET DEFAULT 'follow'::text;
  DROP TYPE "public"."enum__pages_v_version_seo_robots_follow";
  CREATE TYPE "public"."enum__pages_v_version_seo_robots_follow" AS ENUM('follow', 'nofollow');
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_follow" SET DEFAULT 'follow'::"public"."enum__pages_v_version_seo_robots_follow";
  ALTER TABLE "_pages_v" ALTER COLUMN "version_seo_robots_follow" SET DATA TYPE "public"."enum__pages_v_version_seo_robots_follow" USING "version_seo_robots_follow"::"public"."enum__pages_v_version_seo_robots_follow";
  ALTER TABLE "seo_suggestions" ALTER COLUMN "proposed_noindex" SET DATA TYPE text;
  ALTER TABLE "seo_suggestions" ALTER COLUMN "proposed_noindex" SET DEFAULT 'no_change'::text;
  DROP TYPE "public"."enum_seo_suggestions_proposed_noindex";
  CREATE TYPE "public"."enum_seo_suggestions_proposed_noindex" AS ENUM('no_change', 'index', 'noindex');
  ALTER TABLE "seo_suggestions" ALTER COLUMN "proposed_noindex" SET DEFAULT 'no_change'::"public"."enum_seo_suggestions_proposed_noindex";
  ALTER TABLE "seo_suggestions" ALTER COLUMN "proposed_noindex" SET DATA TYPE "public"."enum_seo_suggestions_proposed_noindex" USING "proposed_noindex"::"public"."enum_seo_suggestions_proposed_noindex";
  DROP INDEX "pages_seo_seo_twitter_image_idx";
  DROP INDEX "_pages_v_version_seo_version_seo_twitter_image_idx";
  DROP INDEX "posts_seo_seo_twitter_image_idx";
  DROP INDEX "_posts_v_version_seo_version_seo_twitter_image_idx";
  DROP INDEX "seo_suggestions_page_idx";
  DROP INDEX "seo_settings_defaults_defaults_share_image_idx";
  ALTER TABLE "seo_suggestions" ALTER COLUMN "post_id" SET NOT NULL;
  ALTER TABLE "pages" DROP COLUMN "seo_og_type";
  ALTER TABLE "pages" DROP COLUMN "seo_og_site_name";
  ALTER TABLE "pages" DROP COLUMN "seo_twitter_card";
  ALTER TABLE "pages" DROP COLUMN "seo_twitter_title";
  ALTER TABLE "pages" DROP COLUMN "seo_twitter_description";
  ALTER TABLE "pages" DROP COLUMN "seo_twitter_image_id";
  ALTER TABLE "pages" DROP COLUMN "seo_twitter_image_alt";
  ALTER TABLE "pages" DROP COLUMN "seo_proposal";
  ALTER TABLE "pages" DROP COLUMN "page_schema_type";
  ALTER TABLE "pages" DROP COLUMN "page_schema_name";
  ALTER TABLE "pages" DROP COLUMN "page_schema_item_type";
  ALTER TABLE "pages" DROP COLUMN "page_schema_rating_value";
  ALTER TABLE "pages" DROP COLUMN "page_schema_best_rating";
  ALTER TABLE "pages" DROP COLUMN "page_schema_worst_rating";
  ALTER TABLE "pages" DROP COLUMN "page_schema_rating_count";
  ALTER TABLE "pages" DROP COLUMN "page_schema_review_count";
  ALTER TABLE "pages" DROP COLUMN "page_schema_ratings_visible";
  ALTER TABLE "pages" DROP COLUMN "page_schema_rating_source";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_og_type";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_og_site_name";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_twitter_card";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_twitter_title";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_twitter_description";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_twitter_image_id";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_twitter_image_alt";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_proposal";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_type";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_name";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_item_type";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_rating_value";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_best_rating";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_worst_rating";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_rating_count";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_review_count";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_ratings_visible";
  ALTER TABLE "_pages_v" DROP COLUMN "version_page_schema_rating_source";
  ALTER TABLE "posts" DROP COLUMN "seo_focus_phrase";
  ALTER TABLE "posts" DROP COLUMN "seo_pillar";
  ALTER TABLE "posts" DROP COLUMN "seo_og_title";
  ALTER TABLE "posts" DROP COLUMN "seo_og_description";
  ALTER TABLE "posts" DROP COLUMN "seo_og_type";
  ALTER TABLE "posts" DROP COLUMN "seo_og_site_name";
  ALTER TABLE "posts" DROP COLUMN "seo_twitter_card";
  ALTER TABLE "posts" DROP COLUMN "seo_twitter_title";
  ALTER TABLE "posts" DROP COLUMN "seo_twitter_description";
  ALTER TABLE "posts" DROP COLUMN "seo_twitter_image_id";
  ALTER TABLE "posts" DROP COLUMN "seo_twitter_image_alt";
  ALTER TABLE "posts" DROP COLUMN "seo_breadcrumb_title";
  ALTER TABLE "posts" DROP COLUMN "seo_robots_index";
  ALTER TABLE "posts" DROP COLUMN "seo_robots_follow";
  ALTER TABLE "posts" DROP COLUMN "seo_in_sitemap";
  ALTER TABLE "posts" DROP COLUMN "seo_proposal";
  ALTER TABLE "posts" DROP COLUMN "page_schema_type";
  ALTER TABLE "posts" DROP COLUMN "page_schema_name";
  ALTER TABLE "posts" DROP COLUMN "page_schema_item_type";
  ALTER TABLE "posts" DROP COLUMN "page_schema_rating_value";
  ALTER TABLE "posts" DROP COLUMN "page_schema_best_rating";
  ALTER TABLE "posts" DROP COLUMN "page_schema_worst_rating";
  ALTER TABLE "posts" DROP COLUMN "page_schema_rating_count";
  ALTER TABLE "posts" DROP COLUMN "page_schema_review_count";
  ALTER TABLE "posts" DROP COLUMN "page_schema_ratings_visible";
  ALTER TABLE "posts" DROP COLUMN "page_schema_rating_source";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_focus_phrase";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_pillar";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_og_title";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_og_description";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_og_type";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_og_site_name";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_twitter_card";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_twitter_title";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_twitter_description";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_twitter_image_id";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_twitter_image_alt";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_breadcrumb_title";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_robots_index";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_robots_follow";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_in_sitemap";
  ALTER TABLE "_posts_v" DROP COLUMN "version_seo_proposal";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_type";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_name";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_item_type";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_rating_value";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_best_rating";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_worst_rating";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_rating_count";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_review_count";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_ratings_visible";
  ALTER TABLE "_posts_v" DROP COLUMN "version_page_schema_rating_source";
  ALTER TABLE "seo_suggestions" DROP COLUMN "page_id";
  ALTER TABLE "seo_suggestions" DROP COLUMN "proposed_follow";
  ALTER TABLE "seo_settings" DROP COLUMN "defaults_indexing";
  ALTER TABLE "seo_settings" DROP COLUMN "defaults_following";
  ALTER TABLE "seo_settings" DROP COLUMN "defaults_twitter_card";
  ALTER TABLE "seo_settings" DROP COLUMN "defaults_twitter_site";
  ALTER TABLE "seo_settings" DROP COLUMN "defaults_share_image_id";
  DROP TYPE "public"."enum_pages_seo_og_type";
  DROP TYPE "public"."enum_pages_seo_twitter_card";
  DROP TYPE "public"."enum_pages_page_schema_type";
  DROP TYPE "public"."enum_pages_page_schema_item_type";
  DROP TYPE "public"."enum__pages_v_version_seo_og_type";
  DROP TYPE "public"."enum__pages_v_version_seo_twitter_card";
  DROP TYPE "public"."enum__pages_v_version_page_schema_type";
  DROP TYPE "public"."enum__pages_v_version_page_schema_item_type";
  DROP TYPE "public"."enum_posts_seo_og_type";
  DROP TYPE "public"."enum_posts_seo_twitter_card";
  DROP TYPE "public"."enum_posts_seo_robots_index";
  DROP TYPE "public"."enum_posts_seo_robots_follow";
  DROP TYPE "public"."enum_posts_page_schema_type";
  DROP TYPE "public"."enum_posts_page_schema_item_type";
  DROP TYPE "public"."enum__posts_v_version_seo_og_type";
  DROP TYPE "public"."enum__posts_v_version_seo_twitter_card";
  DROP TYPE "public"."enum__posts_v_version_seo_robots_index";
  DROP TYPE "public"."enum__posts_v_version_seo_robots_follow";
  DROP TYPE "public"."enum__posts_v_version_page_schema_type";
  DROP TYPE "public"."enum__posts_v_version_page_schema_item_type";
  DROP TYPE "public"."enum_seo_suggestions_proposed_follow";
  DROP TYPE "public"."enum_seo_settings_defaults_indexing";
  DROP TYPE "public"."enum_seo_settings_defaults_following";
  DROP TYPE "public"."enum_seo_settings_defaults_twitter_card";`)
}
