// node --env-file=<original folder>/.env.staging.local scripts/migrate/export.mjs staging   (or .env.local … production)
// One read-only, repeatable-read transaction: every table, the login rows, sequences, the live schema
// and every stored file. An earlier finished export is renamed, never overwritten. Prints counts only.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import pg from "pg";
import { REFS, folder, readJson, sha256, sourceName } from "./common.mjs";
import { readSchema } from "./pg-schema.mjs";

const name = sourceName();
const { SUPABASE_DB_URL: url, NEXT_PUBLIC_SUPABASE_URL: api, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !api || !key) throw new Error("SUPABASE_DB_URL, NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing");
if (new URL(api).hostname !== `${REFS[name]}.supabase.co` || !decodeURIComponent(new URL(url).username + new URL(url).hostname).includes(REFS[name]))
  throw new Error(`these values are not for the ${name} project`);

const dir = `${folder(name)}.partial`;
rmSync(dir, { recursive: true, force: true }); // only ever an unfinished export of this script
mkdirSync(join(dir, "files"), { recursive: true });
const save = (file, value) => writeFileSync(join(dir, file), JSON.stringify(value, null, 1));

const db = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, options: "-c default_transaction_read_only=on" });
await db.connect();
await db.query("begin isolation level repeatable read read only");
await db.query("set local timezone = 'UTC'; set local datestyle = 'ISO, YMD'; set local extra_float_digits = 3; set local row_security = off");
const q = async (sql, args) => (await db.query(sql, args)).rows;
if ((await q("show transaction_read_only"))[0].transaction_read_only !== "on") throw new Error("the session is not read-only");

const schema = await readSchema(q);
save("schema.json", schema);

// Every value travels as text; arrays as JSON text.
const id = (s) => `"${s.replaceAll('"', '""')}"`;
const tables = {};
for (const { table } of schema.rls) {
  const [ns, rel] = table.split(".");
  const cols = schema.columns.filter((c) => c.table === table);
  const list = cols.map((c) => `${c.type.endsWith("[]") ? `array_to_json(${id(c.name)})::text` : `${id(c.name)}::text`} as ${id(c.name)}`);
  tables[table] = await q(`select ${list.join(", ")} from ${id(ns)}.${id(rel)} order by 1`);
}
const AUTH = ["id", "email", "encrypted_password", "email_confirmed_at", "created_at", "updated_at", "banned_until", "deleted_at"];
tables["auth.users"] = await q(`select ${AUTH.map((c) => `${c}::text as ${c}`).join(", ")} from auth.users order by 1`);
save("tables.json", tables);

const sequences = {};
for (const s of schema.sequences) {
  const [ns, rel] = s.name.split(".");
  sequences[s.name] = (await q(`select last_value::text, is_called from ${id(ns)}.${id(rel)}`))[0];
}
save("sequences.json", sequences);
const migrations = (await q("select version from supabase_migrations.schema_migrations order by 1")).map((r) => r.version);
const other = (await q("select (select count(*) from auth.mfa_factors)::int as mfa_factors, (select count(*) from auth.identities where provider <> 'email')::int as other_logins"))[0];
const buckets = await q("select id, public, file_size_limit::text, array_to_json(allowed_mime_types)::text as allowed_mime_types from storage.buckets order by 1");
const objects = await q(`select bucket_id as bucket, name as path, metadata ->> 'mimetype' as type, metadata ->> 'size' as size, created_at::text
  from storage.objects order by 1, 2`);
await db.query("rollback");
await db.end();

const files = [];
await Promise.all(
  Array.from({ length: 6 }, async (_, w) => {
    for (let i = w; i < objects.length; i += 6) {
      const o = objects[i];
      const at = `${api}/storage/v1/object/${[o.bucket, ...o.path.split("/")].map(encodeURIComponent).join("/")}`;
      const r = await fetch(at, { headers: { apikey: key, authorization: `Bearer ${key}` } });
      if (!r.ok) throw new Error(`file ${i} of ${o.bucket}: HTTP ${r.status}`);
      const body = Buffer.from(await r.arrayBuffer());
      if (o.size != null && Number(o.size) !== body.length) throw new Error(`file ${i} of ${o.bucket}: ${body.length} bytes, expected ${o.size}`);
      const to = join(dir, "files", o.bucket, ...o.path.split("/"));
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, body);
      files[i] = { ...o, type: o.type ?? r.headers.get("content-type"), size: body.length, sha256: sha256(body) };
    }
  }),
);
save("storage.json", { buckets, files });
const checksums = Object.fromEntries(["schema.json", "tables.json", "sequences.json", "storage.json"].map((f) => [f, sha256(readFileSync(join(dir, f)))]));
save("manifest.json", { name, ref: REFS[name], exported_at: new Date().toISOString(), migrations, ...other, checksums });

const done = folder(name);
if (existsSync(done)) renameSync(done, `${done}-${readJson(done, "manifest.json").exported_at.replace(/[:.]/g, "")}`);
renameSync(dir, done);
console.log(name, "migrations:", migrations.length, "mfa/other logins:", other.mfa_factors, other.other_logins);
for (const [t, rows] of Object.entries(tables)) console.log(String(rows.length).padStart(7), t);
console.log(String(files.length).padStart(7), "files", buckets.map((b) => b.id).join(" "));
