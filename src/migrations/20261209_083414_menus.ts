import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_menus_items_submenu_nested_type" AS ENUM('custom', 'page', 'post', 'category');
  CREATE TYPE "public"."enum_menus_items_submenu_nested_page" AS ENUM('home', 'blog');
  CREATE TYPE "public"."enum_menus_items_submenu_type" AS ENUM('custom', 'page', 'post', 'category');
  CREATE TYPE "public"."enum_menus_items_submenu_page" AS ENUM('home', 'blog');
  CREATE TYPE "public"."enum_menus_items_type" AS ENUM('custom', 'page', 'post', 'category');
  CREATE TYPE "public"."enum_menus_items_page" AS ENUM('home', 'blog');
  CREATE TYPE "public"."enum_menus_locations" AS ENUM('main', 'mobile', 'footer', 'legal');
  CREATE TABLE "menus_items_submenu_nested" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"type" "enum_menus_items_submenu_nested_type" DEFAULT 'custom' NOT NULL,
  	"label" varchar,
  	"url" varchar,
  	"page" "enum_menus_items_submenu_nested_page",
  	"post_id" integer,
  	"category_id" integer,
  	"title_attr" varchar,
  	"css_classes" varchar,
  	"rel" varchar,
  	"new_tab" boolean DEFAULT false,
  	"description" varchar
  );
  
  CREATE TABLE "menus_items_submenu" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"type" "enum_menus_items_submenu_type" DEFAULT 'custom' NOT NULL,
  	"label" varchar,
  	"url" varchar,
  	"page" "enum_menus_items_submenu_page",
  	"post_id" integer,
  	"category_id" integer,
  	"title_attr" varchar,
  	"css_classes" varchar,
  	"rel" varchar,
  	"new_tab" boolean DEFAULT false,
  	"description" varchar
  );
  
  CREATE TABLE "menus_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"type" "enum_menus_items_type" DEFAULT 'custom' NOT NULL,
  	"label" varchar,
  	"url" varchar,
  	"page" "enum_menus_items_page",
  	"post_id" integer,
  	"category_id" integer,
  	"title_attr" varchar,
  	"css_classes" varchar,
  	"rel" varchar,
  	"new_tab" boolean DEFAULT false,
  	"description" varchar
  );
  
  CREATE TABLE "menus_locations" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_menus_locations",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "menus" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"auto_add_categories" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "menus_id" integer;
  ALTER TABLE "menus_items_submenu_nested" ADD CONSTRAINT "menus_items_submenu_nested_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items_submenu_nested" ADD CONSTRAINT "menus_items_submenu_nested_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items_submenu_nested" ADD CONSTRAINT "menus_items_submenu_nested_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."menus_items_submenu"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "menus_items_submenu" ADD CONSTRAINT "menus_items_submenu_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items_submenu" ADD CONSTRAINT "menus_items_submenu_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items_submenu" ADD CONSTRAINT "menus_items_submenu_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."menus_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "menus_items" ADD CONSTRAINT "menus_items_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items" ADD CONSTRAINT "menus_items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "menus_items" ADD CONSTRAINT "menus_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."menus"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "menus_locations" ADD CONSTRAINT "menus_locations_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."menus"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "menus_items_submenu_nested_order_idx" ON "menus_items_submenu_nested" USING btree ("_order");
  CREATE INDEX "menus_items_submenu_nested_parent_id_idx" ON "menus_items_submenu_nested" USING btree ("_parent_id");
  CREATE INDEX "menus_items_submenu_nested_post_idx" ON "menus_items_submenu_nested" USING btree ("post_id");
  CREATE INDEX "menus_items_submenu_nested_category_idx" ON "menus_items_submenu_nested" USING btree ("category_id");
  CREATE INDEX "menus_items_submenu_order_idx" ON "menus_items_submenu" USING btree ("_order");
  CREATE INDEX "menus_items_submenu_parent_id_idx" ON "menus_items_submenu" USING btree ("_parent_id");
  CREATE INDEX "menus_items_submenu_post_idx" ON "menus_items_submenu" USING btree ("post_id");
  CREATE INDEX "menus_items_submenu_category_idx" ON "menus_items_submenu" USING btree ("category_id");
  CREATE INDEX "menus_items_order_idx" ON "menus_items" USING btree ("_order");
  CREATE INDEX "menus_items_parent_id_idx" ON "menus_items" USING btree ("_parent_id");
  CREATE INDEX "menus_items_post_idx" ON "menus_items" USING btree ("post_id");
  CREATE INDEX "menus_items_category_idx" ON "menus_items" USING btree ("category_id");
  CREATE INDEX "menus_locations_order_idx" ON "menus_locations" USING btree ("order");
  CREATE INDEX "menus_locations_parent_idx" ON "menus_locations" USING btree ("parent_id");
  CREATE INDEX "menus_updated_at_idx" ON "menus" USING btree ("updated_at");
  CREATE INDEX "menus_created_at_idx" ON "menus" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_menus_fk" FOREIGN KEY ("menus_id") REFERENCES "public"."menus"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_menus_id_idx" ON "payload_locked_documents_rels" USING btree ("menus_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "menus_items_submenu_nested" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "menus_items_submenu" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "menus_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "menus_locations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "menus" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "menus_items_submenu_nested" CASCADE;
  DROP TABLE "menus_items_submenu" CASCADE;
  DROP TABLE "menus_items" CASCADE;
  DROP TABLE "menus_locations" CASCADE;
  DROP TABLE "menus" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_menus_fk";
  
  DROP INDEX "payload_locked_documents_rels_menus_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "menus_id";
  DROP TYPE "public"."enum_menus_items_submenu_nested_type";
  DROP TYPE "public"."enum_menus_items_submenu_nested_page";
  DROP TYPE "public"."enum_menus_items_submenu_type";
  DROP TYPE "public"."enum_menus_items_submenu_page";
  DROP TYPE "public"."enum_menus_items_type";
  DROP TYPE "public"."enum_menus_items_page";
  DROP TYPE "public"."enum_menus_locations";`)
}
