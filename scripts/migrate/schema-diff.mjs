// node scripts/migrate/schema-diff.mjs staging|production — the live structure against the migration files.
import { backup, readJson, sourceName } from "./common.mjs";
import { MIGRATIONS, migrate, oldDb } from "./old-db.mjs";
import { readSchema } from "./pg-schema.mjs";

const name = sourceName();
const { dir, manifest } = backup(name);
const live = readJson(dir, "schema.json");
const db = await oldDb();
await migrate(db, MIGRATIONS.filter((f) => manifest.migrations.includes(f.split("_")[0])));
const files = JSON.parse(JSON.stringify(await readSchema(async (sql) => (await db.query(sql)).rows)));

let n = 0;
const squeeze = (row) => JSON.stringify(row).replace(/(\\r|\\n|\s)+/g, " ");
for (const part of Object.keys(files)) {
  const [a, b] = [live[part].map(squeeze), files[part].map(squeeze)];
  for (const x of a.filter((r) => !b.includes(r))) console.log(`${part}: only LIVE   ${x.slice(0, 260)}`, ++n && "");
  for (const x of b.filter((r) => !a.includes(r))) console.log(`${part}: only FILES  ${x.slice(0, 260)}`, ++n && "");
  console.log(`${part}: ${a.length} live, ${b.length} in files`);
}
console.log(n ? `${n} differences` : "SAME");
