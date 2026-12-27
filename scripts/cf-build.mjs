// `npm run cf:build`: the OpenNext build for Cloudflare Workers, run only from a clean folder.
// OpenNext copies every .env file it finds into the Worker, secrets included, so pass values with
// `node --env-file=<path outside this folder> scripts/cf-build.mjs`. Extra arguments go to OpenNext.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const envFiles = readdirSync(".").filter((f) => f.startsWith(".env") && f !== ".env.example");
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
const refused = envFiles.length
  ? `${envFiles.join(", ")} would be copied into the Worker. Build in a clean worktree.`
  : !appUrl || appUrl.includes("localhost")
    ? "NEXT_PUBLIC_APP_URL must be the public address: unit labels print it."
    : null;
if (refused) {
  console.error(`REFUSED: ${refused}`);
  process.exit(2);
}
const cli = "node_modules/@opennextjs/cloudflare/dist/cli/index.js";
process.exit(spawnSync(process.execPath, [cli, "build", ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1);
