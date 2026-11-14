// Runs a Supabase CLI command against SUPABASE_DB_URL from .env.local, e.g. `npm run db:push`.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error("SUPABASE_DB_URL is not set (see .env.example)");
const cli = fileURLToPath(new URL("../node_modules/supabase/dist/supabase.js", import.meta.url));
const { status } = spawnSync(process.execPath, [cli, ...process.argv.slice(2), "--db-url", url], { stdio: "inherit" });
process.exit(status ?? 1);
