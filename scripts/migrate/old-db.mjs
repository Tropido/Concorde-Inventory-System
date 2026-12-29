// The old database without Supabase: PGlite, a small stand-in for its auth and storage schemas, and
// the migration files. Used to compare schemas, to record the old behaviour and to upgrade Production.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const DIR = new URL("../../supabase/migrations/", import.meta.url);
export const MIGRATIONS = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();

const STAND_IN = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
-- What a Supabase project grants on every new object in public (both live projects have it).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema auth; create schema storage;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, encrypted_password text, raw_user_meta_data jsonb,
  email_confirmed_at timestamptz, created_at timestamptz default now(), updated_at timestamptz, banned_until timestamptz, deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
`;

export async function oldDb() {
  const db = await PGlite.create();
  await db.exec(STAND_IN);
  await db.exec("set timezone = 'UTC'");
  return db;
}
export async function migrate(db, files = MIGRATIONS) {
  for (const f of files) await db.exec(readFileSync(new URL(f, DIR), "utf8"));
}
