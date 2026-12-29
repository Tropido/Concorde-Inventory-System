// node scripts/migrate/import.mjs <backup name> <d1 database> <r2 bucket> [--production]
// Loads an export into an empty D1 database and an empty bucket. Refuses anything it does not know.
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TABLES } from "../../lib/server/schema.ts";
import { backup, readJson } from "./common.mjs";
import { LOCAL, config, pool, query, wrangler } from "./d1.mjs";
import { COUNTERS, ORDER, checkTables, columnsOf, convert, counterValue, logins } from "./mapping.mjs";

const [name, db, bucket] = process.argv.slice(2);
if (!name || !db || !bucket) throw new Error("usage: import.mjs <backup> <database> <bucket>");
const cfg = config(process.argv.includes("--production"));
const { dir, tables, sequences, storage } = backup(name);
const schema = readJson(dir, "schema.json");
checkTables(tables);

const literal = (v) => (v === null ? "null" : typeof v === "number" ? String(v) : `'${v.replaceAll("'", "''")}'`);
const statements = [];
function insert(table, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  let batch = [];
  let size = 0;
  const flush = () => {
    if (batch.length) statements.push(`insert into ${table} (${cols.join(", ")}) values\n${batch.join(",\n")};`);
    batch = [];
    size = 0;
  };
  for (const r of rows) {
    const line = `(${cols.map((c) => literal(r[c])).join(", ")})`;
    const bytes = Buffer.byteLength(line);
    if (bytes > 90_000) throw new Error(`${table}: a row is too large for one statement`);
    if (size + bytes > 60_000) flush();
    batch.push(line);
    size += bytes + 2;
  }
  flush();
}
const accounts = logins(tables["auth.users"], tables["public.app_user"]);
insert("user", accounts.map((a) => a.user));
insert("account", accounts.map((a) => a.account));
for (const t of ORDER) insert(t, convert(t, tables[`public.${t}`], columnsOf(t, schema)));
insert("counter", Object.entries(COUNTERS).map(([n, seq]) => ({ name: n, value: counterValue(sequences[seq]) })));
statements.push("delete from sqlite_sequence where name = 'audit_log';", `insert into sqlite_sequence (name, seq) values ('audit_log', ${counterValue(sequences["public.audit_log_id_seq"])});`);

const filled = (await query(db, Object.keys(TABLES).map((t) => `select '${t}' as t where exists (select 1 from "${t}")`).join("; "), cfg)).map((r) => r.t);
if (filled.length) throw new Error(`REFUSED: ${db} already has rows in ${filled.join(", ")}`);
if (!LOCAL && Number(JSON.parse(await wrangler(["r2", "bucket", "info", bucket, "--json", ...cfg])).object_count)) throw new Error(`REFUSED: ${bucket} already has files`);

const file = join(dir, "import.sql"); // personal data: stays in the backup folder and is removed below
try {
  writeFileSync(file, statements.join("\n"));
  await wrangler(["d1", "execute", db, "--remote", "-y", "--file", file, ...cfg]);
} finally {
  rmSync(file, { force: true });
}
await pool(storage.files, (f) => wrangler(["r2", "object", "put", `${bucket}/${f.bucket}/${f.path}`, "--file", join(dir, "files", f.bucket, ...f.path.split("/")), "--content-type", f.type, "--remote", ...cfg]));
console.log(`loaded ${ORDER.length} tables and the logins into ${db}, ${storage.files.length} files into ${bucket}`);
