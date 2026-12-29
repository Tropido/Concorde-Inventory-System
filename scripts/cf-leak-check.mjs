// Before every Cloudflare deploy: no secret of these env files may be inside .open-next.
//   node scripts/cf-leak-check.mjs <env file> [<env file> …]      Prints names only, never values.
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { parseEnv } from "node:util";

const secrets = process.argv.slice(2).flatMap((path) => {
  const { SUPABASE_SECRET_KEY: key, SUPABASE_DB_URL: db, BETTER_AUTH_SECRET: auth, DEMO_LOGINS: demo } = parseEnv(readFileSync(path, "utf8"));
  if (!(key && db) && !auth) throw new Error(`${path}: no secret of this app in it`);
  const password = db?.match(/^\w+:\/\/[^:]+:(.+)@/)?.[1];
  if (db && !password) throw new Error(`${path}: no password in SUPABASE_DB_URL`);
  return [key, db, password, password && decodeURIComponent(password), auth, ...(demo ?? "").split(",").map((pair) => pair.slice(pair.indexOf(":") + 1))].filter(Boolean);
});
if (!secrets.length) throw new Error("Pass the env files to check against.");
const files = readdirSync(".open-next", { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
if (!files.length) throw new Error(".open-next is empty");
const leaks = files
  .map((f) => join(f.parentPath, f.name))
  .filter((path) => {
    if (/^\.(env|dev\.vars)/.test(basename(path))) return true;
    const content = readFileSync(path);
    return secrets.some((s) => content.includes(s));
  });
for (const path of leaks) console.log(`LEAK ${path}`);
if (!leaks.length) console.log("clean");
process.exitCode = leaks.length ? 1 : 0;
