// Creates a staff account with a role, for the first admin; afterwards admins use Settings.
// npm run user:create -- --to test --email karim@example.com --password '…' --name "Karim Ayari" --role worker [--language ar]
// --to says which database: local (npm run dev), test or production.
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { stamp } from "../lib/server/db.ts";
import { ENUMS } from "../lib/server/schema.ts";
import { accountRows, passwordFits } from "../lib/server/users.ts";
import { config, wrangler } from "./migrate/d1.mjs";

const DB = { local: "concorde-inventory-test", test: "concorde-inventory-test", production: "concorde-inventory" };
const text = { type: "string" };
const { values: v } = parseArgs({ options: { to: text, email: text, password: text, name: text, role: { ...text, default: "worker" }, language: { ...text, default: "fr" } } });
if (!DB[v.to] || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email ?? "") || !passwordFits(v.password ?? "") || !v.name || !ENUMS["app_user.role"].includes(v.role) || !ENUMS["app_user.language"].includes(v.language)) {
  console.error(`usage: npm run user:create -- --to local|test|production --email … --password … --name "…" --role ${ENUMS["app_user.role"].join("|")} [--language fr|en|ar]\nThe password needs 8 to 72 characters.`);
  process.exit(1);
}

const { user, account, staff } = await accountRows(v);
const audit = { table_name: "app_user", row_id: staff.id, action: "insert", after: JSON.stringify(staff), at: stamp() };
const literal = (x) => (x === null ? "null" : typeof x === "string" ? `'${x.replaceAll("'", "''")}'` : Number(x));
const insert = (table, row) => `insert into "${table}" (${Object.keys(row).map((k) => `"${k}"`)}) values (${Object.values(row).map(literal)});`;
// A file, because the password hash must not show in the list of running programs.
const file = join(tmpdir(), `user-${staff.id}.sql`);
try {
  writeFileSync(file, [insert("user", user), insert("account", account), insert("app_user", staff), insert("audit_log", audit)].join("\n"), { mode: 0o600 });
  await wrangler(["d1", "execute", DB[v.to], v.to === "local" ? "--local" : "--remote", "--yes", "--file", file, ...config(v.to === "production")]);
} finally {
  rmSync(file, { force: true });
}
console.log(`${v.role} ${v.email} created (${v.to})`);
