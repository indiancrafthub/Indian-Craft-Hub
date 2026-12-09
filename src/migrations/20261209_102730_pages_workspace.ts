import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pages_role" AS ENUM('standard', 'home', 'blog', 'contact', 'about');
  CREATE TYPE "public"."enum_pages_seo_robots_index" AS ENUM('index', 'noindex');
  CREATE TYPE "public"."enum_pages_seo_robots_follow" AS ENUM('follow', 'nofollow');
  CREATE TYPE "public"."enum_pages_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__pages_v_version_role" AS ENUM('standard', 'home', 'blog', 'contact', 'about');
  CREATE TYPE "public"."enum__pages_v_version_seo_robots_index" AS ENUM('index', 'noindex');
  CREATE TYPE "public"."enum__pages_v_version_seo_robots_follow" AS ENUM('follow', 'nofollow');
  CREATE TYPE "public"."enum__pages_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_page_templates_kind" AS ENUM('section', 'layout');
  CREATE TYPE "public"."enum_seo_settings_index_now_endpoint" AS ENUM('https://api.indexnow.org/indexnow', 'https://www.bing.com/indexnow', 'https://yandex.com/indexnow');
  ALTER TYPE "public"."enum_menus_items_submenu_nested_type" ADD VALUE 'cmsPage' BEFORE 'page';
  ALTER TYPE "public"."enum_menus_items_submenu_type" ADD VALUE 'cmsPage' BEFORE 'page';
  ALTER TYPE "public"."enum_menus_items_type" ADD VALUE 'cmsPage' BEFORE 'page';
  CREATE TABLE "pages" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"role" "enum_pages_role" DEFAULT 'standard',
  	"slug" varchar,
  	"path" varchar,
  	"layout" jsonb,
  	"legacy_content" jsonb,
  	"seo_meta_title" varchar,
  	"seo_meta_description" varchar,
  	"seo_focus_phrase" varchar,
  	"seo_pillar" boolean DEFAULT false,
  	"seo_og_title" varchar,
  	"seo_og_description" varchar,
  	"seo_og_image_id" integer,
  	"seo_breadcrumb_title" varchar,
  	"seo_canonical_url" varchar,
  	"seo_robots_index" "enum_pages_seo_robots_index" DEFAULT 'index',
  	"seo_robots_follow" "enum_pages_seo_robots_follow" DEFAULT 'follow',
  	"seo_in_sitemap" boolean DEFAULT true,
  	"seo_score" numeric,
  	"last_editor_id" integer,
  	"published_at" timestamp(3) with time zone,
  	"edit_rev" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"deleted_at" timestamp(3) with time zone,
  	"_status" "enum_pages_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "pages_texts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "pages_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"forms_id" integer
  );
  
  CREATE TABLE "_pages_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_role" "enum__pages_v_version_role" DEFAULT 'standard',
  	"version_slug" varchar,
  	"version_path" varchar,
  	"version_layout" jsonb,
  	"version_legacy_content" jsonb,
  	"version_seo_meta_title" varchar,
  	"version_seo_meta_description" varchar,
  	"version_seo_focus_phrase" varchar,
  	"version_seo_pillar" boolean DEFAULT false,
  	"version_seo_og_title" varchar,
  	"version_seo_og_description" varchar,
  	"version_seo_og_image_id" integer,
  	"version_seo_breadcrumb_title" varchar,
  	"version_seo_canonical_url" varchar,
  	"version_seo_robots_index" "enum__pages_v_version_seo_robots_index" DEFAULT 'index',
  	"version_seo_robots_follow" "enum__pages_v_version_seo_robots_follow" DEFAULT 'follow',
  	"version_seo_in_sitemap" boolean DEFAULT true,
  	"version_seo_score" numeric,
  	"version_last_editor_id" integer,
  	"version_published_at" timestamp(3) with time zone,
  	"version_edit_rev" numeric DEFAULT 0,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version_deleted_at" timestamp(3) with time zone,
  	"version__status" "enum__pages_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean,
  	"autosave" boolean
  );
  
  CREATE TABLE "_pages_v_texts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "_pages_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"forms_id" integer
  );
  
  CREATE TABLE "page_templates" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"description" varchar,
  	"kind" "enum_page_templates_kind" DEFAULT 'section' NOT NULL,
  	"content" jsonb NOT NULL,
  	"root_props" jsonb,
  	"created_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "seo_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"google_verification" varchar,
  	"index_now_enabled" boolean DEFAULT false,
  	"index_now_endpoint" "enum_seo_settings_index_now_endpoint" DEFAULT 'https://api.indexnow.org/indexnow',
  	"index_now_key" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "menus_items_submenu_nested" ADD COLUMN "cms_page_id" integer;
  ALTER TABLE "menus_items_submenu" ADD COLUMN "cms_page_id" integer;
  ALTER TABLE "menus_items" ADD COLUMN "cms_page_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "pages_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "page_templates_id" integer;
  ALTER TABLE "pages" ADD CONSTRAINT "pages_seo_og_image_id_media_id_fk" FOREIGN KEY ("seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages" ADD CONSTRAINT "pages_last_editor_id_users_id_fk" FOREIGN KEY ("last_editor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_texts" ADD CONSTRAINT "pages_texts_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_forms_fk" FOREIGN KEY ("forms_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_parent_id_pages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_version_seo_og_image_id_media_id_fk" FOREIGN KEY ("version_seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_version_last_editor_id_users_id_fk" FOREIGN KEY ("version_last_editor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_texts" ADD CONSTRAINT "_pages_v_texts_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_forms_fk" FOREIGN KEY ("forms_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "page_templates" ADD CONSTRAINT "page_templates_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "pages_role_idx" ON "pages" USING btree ("role");
  CREATE INDEX "pages_slug_idx" ON "pages" USING btree ("slug");
  CREATE INDEX "pages_path_idx" ON "pages" USING btree ("path");
  CREATE INDEX "pages_seo_seo_og_image_idx" ON "pages" USING btree ("seo_og_image_id");
  CREATE INDEX "pages_last_editor_idx" ON "pages" USING btree ("last_editor_id");
  CREATE INDEX "pages_updated_at_idx" ON "pages" USING btree ("updated_at");
  CREATE INDEX "pages_created_at_idx" ON "pages" USING btree ("created_at");
  CREATE INDEX "pages_deleted_at_idx" ON "pages" USING btree ("deleted_at");
  CREATE INDEX "pages__status_idx" ON "pages" USING btree ("_status");
  CREATE INDEX "pages_texts_order_parent" ON "pages_texts" USING btree ("order","parent_id");
  CREATE INDEX "pages_rels_order_idx" ON "pages_rels" USING btree ("order");
  CREATE INDEX "pages_rels_parent_idx" ON "pages_rels" USING btree ("parent_id");
  CREATE INDEX "pages_rels_path_idx" ON "pages_rels" USING btree ("path");
  CREATE INDEX "pages_rels_forms_id_idx" ON "pages_rels" USING btree ("forms_id");
  CREATE INDEX "_pages_v_parent_idx" ON "_pages_v" USING btree ("parent_id");
  CREATE INDEX "_pages_v_version_version_role_idx" ON "_pages_v" USING btree ("version_role");
  CREATE INDEX "_pages_v_version_version_slug_idx" ON "_pages_v" USING btree ("version_slug");
  CREATE INDEX "_pages_v_version_version_path_idx" ON "_pages_v" USING btree ("version_path");
  CREATE INDEX "_pages_v_version_seo_version_seo_og_image_idx" ON "_pages_v" USING btree ("version_seo_og_image_id");
  CREATE INDEX "_pages_v_version_version_last_editor_idx" ON "_pages_v" USING btree ("version_last_editor_id");
  CREATE INDEX "_pages_v_version_version_updated_at_idx" ON "_pages_v" USING btree ("version_updated_at");
  CREATE INDEX "_pages_v_version_version_created_at_idx" ON "_pages_v" USING btree ("version_created_at");
  CREATE INDEX "_pages_v_version_version_deleted_at_idx" ON "_pages_v" USING btree ("version_deleted_at");
  CREATE INDEX "_pages_v_version_version__status_idx" ON "_pages_v" USING btree ("version__status");
  CREATE INDEX "_pages_v_created_at_idx" ON "_pages_v" USING btree ("created_at");
  CREATE INDEX "_pages_v_updated_at_idx" ON "_pages_v" USING btree ("updated_at");
  CREATE INDEX "_pages_v_latest_idx" ON "_pages_v" USING btree ("latest");
  CREATE INDEX "_pages_v_autosave_idx" ON "_pages_v" USING btree ("autosave");
  CREATE INDEX "_pages_v_texts_order_parent" ON "_pages_v_texts" USING btree ("order","parent_id");
  CREATE INDEX "_pages_v_rels_order_idx" ON "_pages_v_rels" USING btree ("order");
  CREATE INDEX "_pages_v_rels_parent_idx" ON "_pages_v_rels" USING btree ("parent_id");
  CREATE INDEX "_pages_v_rels_path_idx" ON "_pages_v_rels" USING btree ("path");
  CREATE INDEX "_pages_v_rels_forms_id_idx" ON "_pages_v_rels" USING btree ("forms_id");
  CREATE INDEX "page_templates_created_by_idx" ON "page_templates" USING btree ("created_by_id");
  CREATE INDEX "page_templates_updated_at_idx" ON "page_templates" USING btree ("updated_at");
  CREATE INDEX "page_templates_created_at_idx" ON "page_templates" USING btree ("created_at");
  ALTER TABLE "menus_items_submenu_nested" ADD CONSTRAINT "menus_items_submenu_nested_cms_page_id_pages_id_fk" FOREIGN KEY ("cms_page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items_submenu" ADD CONSTRAINT "menus_items_submenu_cms_page_id_pages_id_fk" FOREIGN KEY ("cms_page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items" ADD CONSTRAINT "menus_items_cms_page_id_pages_id_fk" FOREIGN KEY ("cms_page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_page_templates_fk" FOREIGN KEY ("page_templates_id") REFERENCES "public"."page_templates"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "menus_items_submenu_nested_cms_page_idx" ON "menus_items_submenu_nested" USING btree ("cms_page_id");
  CREATE INDEX "menus_items_submenu_cms_page_idx" ON "menus_items_submenu" USING btree ("cms_page_id");
  CREATE INDEX "menus_items_cms_page_idx" ON "menus_items" USING btree ("cms_page_id");
  CREATE INDEX "payload_locked_documents_rels_pages_id_idx" ON "payload_locked_documents_rels" USING btree ("pages_id");
  CREATE INDEX "payload_locked_documents_rels_page_templates_id_idx" ON "payload_locked_documents_rels" USING btree ("page_templates_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_texts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_texts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "page_templates" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "seo_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "pages" CASCADE;
  DROP TABLE "pages_texts" CASCADE;
  DROP TABLE "pages_rels" CASCADE;
  DROP TABLE "_pages_v" CASCADE;
  DROP TABLE "_pages_v_texts" CASCADE;
  DROP TABLE "_pages_v_rels" CASCADE;
  DROP TABLE "page_templates" CASCADE;
  DROP TABLE "seo_settings" CASCADE;
  ALTER TABLE "menus_items_submenu_nested" DROP CONSTRAINT "menus_items_submenu_nested_cms_page_id_pages_id_fk";
  
  ALTER TABLE "menus_items_submenu" DROP CONSTRAINT "menus_items_submenu_cms_page_id_pages_id_fk";
  
  ALTER TABLE "menus_items" DROP CONSTRAINT "menus_items_cms_page_id_pages_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_pages_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_page_templates_fk";
  
  ALTER TABLE "menus_items_submenu_nested" ALTER COLUMN "type" SET DATA TYPE text;
  ALTER TABLE "menus_items_submenu_nested" ALTER COLUMN "type" SET DEFAULT 'custom'::text;
  DROP TYPE "public"."enum_menus_items_submenu_nested_type";
  CREATE TYPE "public"."enum_menus_items_submenu_nested_type" AS ENUM('custom', 'page', 'post', 'category');
  ALTER TABLE "menus_items_submenu_nested" ALTER COLUMN "type" SET DEFAULT 'custom'::"public"."enum_menus_items_submenu_nested_type";
  ALTER TABLE "menus_items_submenu_nested" ALTER COLUMN "type" SET DATA TYPE "public"."enum_menus_items_submenu_nested_type" USING "type"::"public"."enum_menus_items_submenu_nested_type";
  ALTER TABLE "menus_items_submenu" ALTER COLUMN "type" SET DATA TYPE text;
  ALTER TABLE "menus_items_submenu" ALTER COLUMN "type" SET DEFAULT 'custom'::text;
  DROP TYPE "public"."enum_menus_items_submenu_type";
  CREATE TYPE "public"."enum_menus_items_submenu_type" AS ENUM('custom', 'page', 'post', 'category');
  ALTER TABLE "menus_items_submenu" ALTER COLUMN "type" SET DEFAULT 'custom'::"public"."enum_menus_items_submenu_type";
  ALTER TABLE "menus_items_submenu" ALTER COLUMN "type" SET DATA TYPE "public"."enum_menus_items_submenu_type" USING "type"::"public"."enum_menus_items_submenu_type";
  ALTER TABLE "menus_items" ALTER COLUMN "type" SET DATA TYPE text;
  ALTER TABLE "menus_items" ALTER COLUMN "type" SET DEFAULT 'custom'::text;
  DROP TYPE "public"."enum_menus_items_type";
  CREATE TYPE "public"."enum_menus_items_type" AS ENUM('custom', 'page', 'post', 'category');
  ALTER TABLE "menus_items" ALTER COLUMN "type" SET DEFAULT 'custom'::"public"."enum_menus_items_type";
  ALTER TABLE "menus_items" ALTER COLUMN "type" SET DATA TYPE "public"."enum_menus_items_type" USING "type"::"public"."enum_menus_items_type";
  DROP INDEX "menus_items_submenu_nested_cms_page_idx";
  DROP INDEX "menus_items_submenu_cms_page_idx";
  DROP INDEX "menus_items_cms_page_idx";
  DROP INDEX "payload_locked_documents_rels_pages_id_idx";
  DROP INDEX "payload_locked_documents_rels_page_templates_id_idx";
  ALTER TABLE "menus_items_submenu_nested" DROP COLUMN "cms_page_id";
  ALTER TABLE "menus_items_submenu" DROP COLUMN "cms_page_id";
  ALTER TABLE "menus_items" DROP COLUMN "cms_page_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "pages_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "page_templates_id";
  DROP TYPE "public"."enum_pages_role";
  DROP TYPE "public"."enum_pages_seo_robots_index";
  DROP TYPE "public"."enum_pages_seo_robots_follow";
  DROP TYPE "public"."enum_pages_status";
  DROP TYPE "public"."enum__pages_v_version_role";
  DROP TYPE "public"."enum__pages_v_version_seo_robots_index";
  DROP TYPE "public"."enum__pages_v_version_seo_robots_follow";
  DROP TYPE "public"."enum__pages_v_version_status";
  DROP TYPE "public"."enum_page_templates_kind";
  DROP TYPE "public"."enum_seo_settings_index_now_endpoint";`)
}
