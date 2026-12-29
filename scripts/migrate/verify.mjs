// node scripts/migrate/verify.mjs <backup name> <d1 database> <r2 bucket> [--production]
// Reads D1 and R2 back, undoes each conversion and compares with the export. Never prints a value.
import { backup, readJson, sha256 } from "./common.mjs";
import { config, copyOf, pool, wrangler } from "./d1.mjs";
import { COUNTERS, ORDER, checkTables, columnsOf, counterValue, logins } from "./mapping.mjs";

const [name, db, bucket] = process.argv.slice(2);
if (!name || !db || !bucket) throw new Error("usage: verify.mjs <backup> <database> <bucket>");
const cfg = config(process.argv.includes("--production"));
const { dir, manifest, tables, sequences, storage } = backup(name);
const schema = readJson(dir, "schema.json");
checkTables(tables);
const wrong = [];
let rows = 0;
let fields = 0;
const asIs = (v) => v;

const copy = await copyOf(db, cfg);
/** `expected`: one { id, values: [column, source text, way back to that text][] } per source row. */
const compare = (table, expected, key) => {
  const got = new Map(copy.prepare(`select * from "${table}"`).all().map((r) => [key(r), r]));
  if (got.size !== expected.length) wrong.push(`${table}: ${got.size} rows, expected ${expected.length}`);
  for (const { id, values } of expected) {
    const r = got.get(id);
    if (!r) {
      wrong.push(`${table} ${id}: missing`);
      continue;
    }
    rows++;
    for (const [column, want, back] of values) {
      fields++;
      if ((r[column] === null ? null : back(r[column])) !== want) wrong.push(`${table} ${id}: ${column}`);
    }
  }
};
for (const t of ORDER) {
  const plan = columnsOf(t, schema);
  const keys = { service_order_unit: ["order_id", "unit_id"], rank_rule: ["rank"] }[t] ?? ["id"];
  const id = (r) => keys.map((k) => r[k]).join("/");
  compare(t, tables[`public.${t}`].map((r) => ({ id: id(r), values: plan.map((p) => [p.to, r[p.from], p.conv.back]) })), id);
}
const whole = (r) => ({ id: r.id, values: Object.entries(r).map(([c, v]) => [c, v, asIs]) });
const accounts = logins(tables["auth.users"], tables["public.app_user"]);
compare("user", accounts.map((a) => whole(a.user)), (r) => r.id);
compare("account", accounts.map((a) => whole(a.account)), (r) => r.id);
compare("counter", Object.entries(COUNTERS).map(([n, seq]) => ({ id: n, values: [["value", counterValue(sequences[seq]), asIs]] })), (r) => r.name);
const broken = copy.prepare("pragma foreign_key_check").all().length;
if (broken) wrong.push(`${broken} broken foreign keys`);
await pool(storage.files, async (f) => {
  const body = await wrangler(["r2", "object", "get", `${bucket}/${f.bucket}/${f.path}`, "--pipe", "--remote", ...cfg]);
  if (sha256(body) !== f.sha256 || body.length !== f.size) wrong.push(`file ${f.bucket}/${f.path}`);
});
for (const w of wrong.slice(0, 50)) console.log(w);
console.log(wrong.length ? `NOT IDENTICAL: ${wrong.length} differences` : `IDENTICAL: ${ORDER.length + 1} source tables (${manifest.name}), ${rows} rows, ${fields} fields, ${storage.files.length} files`);
process.exitCode = wrong.length ? 1 : 0;
