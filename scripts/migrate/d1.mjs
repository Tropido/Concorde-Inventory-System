// D1 and R2 through wrangler, with the login already on this PC.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { TABLES } from "../../lib/server/schema.ts";

const CLI = "node_modules/wrangler/bin/wrangler.js";
export const config = (production) => ["--config", production ? "wrangler.production.jsonc" : "wrangler.jsonc"];

/** D1_LOCAL=<folder>: the database and files `wrangler dev --persist-to <folder>` uses, instead of the ones at Cloudflare. */
export const LOCAL = process.env.D1_LOCAL;
export const wrangler = (args) =>
  new Promise((resolve, reject) => {
    const target = args.flatMap((a) => (a === "--remote" && LOCAL ? ["--local", "--persist-to", LOCAL] : [a]));
    const child = execFile(process.execPath, [CLI, ...target], { maxBuffer: 1 << 28, timeout: 300_000, encoding: "buffer", env: { ...process.env, CI: "1", NO_COLOR: "1" } }, (err, out, errOut) => {
      if (!err) return resolve(out);
      // The failed statement may hold personal data: keep only wrangler's error line, without quoted text.
      const line = `${out}\n${errOut}`.split("\n").find((l) => /✘|"text"|error(?!": \{)/i.test(l)) ?? err.code ?? "";
      reject(new Error(`wrangler ${args.slice(0, 3).join(" ")}: ${String(line).replace(/'[^']*'/g, "'…'").slice(0, 300)}`));
    });
    child.stdin.end();
  });
export const query = async (db, sql, cfg) => JSON.parse(await wrangler(["d1", "execute", db, "--remote", "--json", "--command", sql, ...cfg])).flatMap((r) => r.results);

/** Runs `work` on every item, a few at a time. */
export async function pool(items, work, size = 6) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

const PAGE = 2500;
/** The whole database read into SQLite in memory. */
export async function copyOf(db, cfg) {
  const tables = Object.keys(TABLES);
  const counts = await query(db, tables.map((t) => `select '${t}' as t, count(*) as n from "${t}"`).join("; "), cfg);
  const small = counts.filter((c) => c.n && c.n <= 500);
  const pages = counts.filter((c) => c.n > 500).flatMap((c) => Array.from({ length: Math.ceil(c.n / PAGE) }, (_, i) => [[c.t, `select * from "${c.t}" order by rowid limit ${PAGE} offset ${i * PAGE}`]]));
  if (small.length) pages.push(small.map((c) => [c.t, `select * from "${c.t}"`]));
  const copy = new DatabaseSync(":memory:");
  copy.exec("pragma foreign_keys = off");
  copy.exec(readFileSync("migrations/0001_schema.sql", "utf8").replace(/^create trigger [\s\S]*? end;$/gm, "")); // the triggers would mind the order
  await pool(pages, async (page) => {
    const results = JSON.parse(await wrangler(["d1", "execute", db, "--remote", "--json", "--command", page.map((p) => p[1]).join("; "), ...cfg]));
    page.forEach(([t], i) => {
      for (const r of results[i].results) {
        const cols = Object.keys(r);
        copy.prepare(`insert into "${t}" (${cols.map((c) => `"${c}"`).join(", ")}) values (${cols.map(() => "?").join(", ")})`).run(...Object.values(r));
      }
    });
  });
  for (const c of counts) if (copy.prepare(`select count(*) n from "${c.t}"`).get().n !== c.n) throw new Error(`${c.t} changed while it was read`);
  return copy;
}
