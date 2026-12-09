import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_forms_fields_file_kinds" AS ENUM('pdf', 'jpg', 'png', 'webp', 'docx', 'txt');
  CREATE TYPE "public"."enum_forms_fields_rules_operator" AS ENUM('equals', 'not_equals', 'contains', 'filled', 'empty');
  CREATE TYPE "public"."enum_forms_fields_type" AS ENUM('text', 'email', 'tel', 'url', 'number', 'date', 'textarea', 'select', 'multiselect', 'radio', 'checkboxes', 'consent', 'file', 'hidden', 'heading', 'submit');
  CREATE TYPE "public"."enum_forms_fields_width" AS ENUM('full', 'half');
  CREATE TYPE "public"."enum_forms_fields_hidden_source" AS ENUM('page_url', 'page_title', 'query_param', 'static');
  CREATE TYPE "public"."enum_forms_fields_show_logic" AS ENUM('all', 'any');
  CREATE TYPE "public"."enum_forms_after_submit_mode" AS ENUM('message', 'redirect');
  CREATE TYPE "public"."enum_forms_form_type" AS ENUM('contact', 'enquiry', 'newsletter', 'custom');
  CREATE TYPE "public"."enum_forms_status" AS ENUM('draft', 'published', 'paused', 'archived');
  CREATE TYPE "public"."enum_forms_template" AS ENUM('contact', 'enquiry', 'newsletter', 'blank');
  CREATE TABLE "forms_fields_choices" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"value" varchar
  );
  
  CREATE TABLE "forms_fields_file_kinds" (
  	"order" integer NOT NULL,
  	"parent_id" varchar NOT NULL,
  	"value" "enum_forms_fields_file_kinds",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "forms_fields_rules" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"field" varchar NOT NULL,
  	"operator" "enum_forms_fields_rules_operator" DEFAULT 'equals' NOT NULL,
  	"value" varchar
  );
  
  CREATE TABLE "forms_fields" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"type" "enum_forms_fields_type" DEFAULT 'text' NOT NULL,
  	"label" varchar NOT NULL,
  	"key" varchar,
  	"required" boolean DEFAULT false,
  	"width" "enum_forms_fields_width" DEFAULT 'full',
  	"sensitive" boolean DEFAULT false,
  	"help_text" varchar,
  	"placeholder" varchar,
  	"default_value" varchar,
  	"min_length" numeric,
  	"max_length" numeric,
  	"min" varchar,
  	"max" varchar,
  	"consent_text" varchar,
  	"max_file_mb" numeric DEFAULT 5,
  	"max_files" numeric DEFAULT 1,
  	"hidden_source" "enum_forms_fields_hidden_source" DEFAULT 'page_url',
  	"param_name" varchar,
  	"show_logic" "enum_forms_fields_show_logic" DEFAULT 'all'
  );
  
  CREATE TABLE "forms_notification_routes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"match" varchar NOT NULL,
  	"inbox" varchar NOT NULL
  );
  
  CREATE TABLE "forms" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"notification_enabled" boolean DEFAULT true,
  	"notification_subject" varchar,
  	"notification_body" varchar,
  	"notification_route_field" varchar,
  	"acknowledgement_enabled" boolean DEFAULT false,
  	"acknowledgement_email_field" varchar,
  	"acknowledgement_subject" varchar,
  	"acknowledgement_body" varchar,
  	"acknowledgement_signature" varchar,
  	"messages_success" varchar DEFAULT 'Thank you! Your message has been sent.',
  	"messages_error" varchar DEFAULT 'Please check the highlighted fields and try again.',
  	"messages_required" varchar DEFAULT 'This field is required.',
  	"messages_unavailable" varchar DEFAULT 'This form is not accepting responses right now. Please try again later.',
  	"after_submit_mode" "enum_forms_after_submit_mode" DEFAULT 'message',
  	"after_submit_redirect_path" varchar,
  	"form_type" "enum_forms_form_type" DEFAULT 'custom',
  	"captcha" boolean DEFAULT false,
  	"newsletter_list" varchar DEFAULT 'main',
  	"newsletter_consent_version" varchar DEFAULT 'v1',
  	"newsletter_confirm_subject" varchar,
  	"newsletter_confirm_body" varchar,
  	"newsletter_welcome_enabled" boolean DEFAULT true,
  	"newsletter_welcome_subject" varchar,
  	"newsletter_welcome_body" varchar,
  	"retention_days" numeric,
  	"internal_notes" varchar,
  	"status" "enum_forms_status" DEFAULT 'draft' NOT NULL,
  	"template" "enum_forms_template" DEFAULT 'contact',
  	"slug" varchar,
  	"uid" varchar,
  	"version" numeric DEFAULT 1,
  	"submission_count" numeric DEFAULT 0,
  	"last_submission_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "forms_texts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "form_email_settings_inboxes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"label" varchar,
  	"email" varchar NOT NULL
  );
  
  CREATE TABLE "form_email_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"sender_name" varchar,
  	"sender_address" varchar,
  	"default_recipient" varchar,
  	"retention_days" numeric DEFAULT 365,
  	"ack_per_address_per_hour" numeric DEFAULT 3,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "forms_id" integer;
  ALTER TABLE "forms_fields_choices" ADD CONSTRAINT "forms_fields_choices_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."forms_fields"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "forms_fields_file_kinds" ADD CONSTRAINT "forms_fields_file_kinds_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."forms_fields"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "forms_fields_rules" ADD CONSTRAINT "forms_fields_rules_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."forms_fields"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "forms_fields" ADD CONSTRAINT "forms_fields_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "forms_notification_routes" ADD CONSTRAINT "forms_notification_routes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "forms_texts" ADD CONSTRAINT "forms_texts_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "form_email_settings_inboxes" ADD CONSTRAINT "form_email_settings_inboxes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."form_email_settings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "forms_fields_choices_order_idx" ON "forms_fields_choices" USING btree ("_order");
  CREATE INDEX "forms_fields_choices_parent_id_idx" ON "forms_fields_choices" USING btree ("_parent_id");
  CREATE INDEX "forms_fields_file_kinds_order_idx" ON "forms_fields_file_kinds" USING btree ("order");
  CREATE INDEX "forms_fields_file_kinds_parent_idx" ON "forms_fields_file_kinds" USING btree ("parent_id");
  CREATE INDEX "forms_fields_rules_order_idx" ON "forms_fields_rules" USING btree ("_order");
  CREATE INDEX "forms_fields_rules_parent_id_idx" ON "forms_fields_rules" USING btree ("_parent_id");
  CREATE INDEX "forms_fields_order_idx" ON "forms_fields" USING btree ("_order");
  CREATE INDEX "forms_fields_parent_id_idx" ON "forms_fields" USING btree ("_parent_id");
  CREATE INDEX "forms_notification_routes_order_idx" ON "forms_notification_routes" USING btree ("_order");
  CREATE INDEX "forms_notification_routes_parent_id_idx" ON "forms_notification_routes" USING btree ("_parent_id");
  CREATE INDEX "forms_status_idx" ON "forms" USING btree ("status");
  CREATE UNIQUE INDEX "forms_slug_idx" ON "forms" USING btree ("slug");
  CREATE UNIQUE INDEX "forms_uid_idx" ON "forms" USING btree ("uid");
  CREATE INDEX "forms_updated_at_idx" ON "forms" USING btree ("updated_at");
  CREATE INDEX "forms_created_at_idx" ON "forms" USING btree ("created_at");
  CREATE INDEX "forms_texts_order_parent" ON "forms_texts" USING btree ("order","parent_id");
  CREATE INDEX "form_email_settings_inboxes_order_idx" ON "form_email_settings_inboxes" USING btree ("_order");
  CREATE INDEX "form_email_settings_inboxes_parent_id_idx" ON "form_email_settings_inboxes" USING btree ("_parent_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_forms_fk" FOREIGN KEY ("forms_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_forms_id_idx" ON "payload_locked_documents_rels" USING btree ("forms_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "forms_fields_choices" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "forms_fields_file_kinds" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "forms_fields_rules" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "forms_fields" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "forms_notification_routes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "forms" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "forms_texts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "form_email_settings_inboxes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "form_email_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "forms_fields_choices" CASCADE;
  DROP TABLE "forms_fields_file_kinds" CASCADE;
  DROP TABLE "forms_fields_rules" CASCADE;
  DROP TABLE "forms_fields" CASCADE;
  DROP TABLE "forms_notification_routes" CASCADE;
  DROP TABLE "forms" CASCADE;
  DROP TABLE "forms_texts" CASCADE;
  DROP TABLE "form_email_settings_inboxes" CASCADE;
  DROP TABLE "form_email_settings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_forms_fk";
  
  DROP INDEX "payload_locked_documents_rels_forms_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "forms_id";
  DROP TYPE "public"."enum_forms_fields_file_kinds";
  DROP TYPE "public"."enum_forms_fields_rules_operator";
  DROP TYPE "public"."enum_forms_fields_type";
  DROP TYPE "public"."enum_forms_fields_width";
  DROP TYPE "public"."enum_forms_fields_hidden_source";
  DROP TYPE "public"."enum_forms_fields_show_logic";
  DROP TYPE "public"."enum_forms_after_submit_mode";
  DROP TYPE "public"."enum_forms_form_type";
  DROP TYPE "public"."enum_forms_status";
  DROP TYPE "public"."enum_forms_template";`)
}
