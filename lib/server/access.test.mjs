// D1 has no row-level security: these rules replace it, so that a forgotten check fails here first.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const ROOT = new URL("../../", import.meta.url);
const files = ["app", "components", "lib", "i18n"].flatMap((d) => readdirSync(new URL(d, ROOT), { recursive: true }).map((f) => `${d}/${f.replaceAll("\\", "/")}`)).filter((f) => /\.tsx?$/.test(f));
const source = Object.fromEntries([...files, "middleware.ts"].map((f) => [f, readFileSync(new URL(f, ROOT), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")]));
const server = Object.keys(source).filter((f) => f.startsWith("lib/server/"));

test("only lib/server/context.ts takes the bindings, and only lib/server uses them", () => {
  const take = Object.keys(source).filter((f) => /getCloudflareContext|cloudflare:workers/.test(source[f]));
  assert.deepEqual(take, ["lib/server/context.ts"]);
  // Everyone else hands the caller on; nobody else opens it, writes SQL or talks to the login library.
  const use = Object.keys(source).filter((f) => !server.includes(f) && /\b(c|me|caller|env)\.(db|files|DB|FILES)\b|\.prepare\(|\.batch\(|"better-auth(?!\/cookies")|"server-only"/.test(source[f]));
  assert.deepEqual(use, []);
});

test("every server function that takes the caller checks the role before anything else", () => {
  const unchecked = [];
  let seen = 0;
  for (const f of server) {
    // Building blocks that work inside a change which was already allowed, and the helpers of db.ts.
    if (f === "lib/server/db.ts") continue;
    for (const m of source[f].matchAll(/export (?:async function|const) (\w+)[^\n]*?\((?:async )?\(?c: Ctx[^\n]*\n?([\s\S]*?)(?=\nexport |$(?![\s\S]))/g)) {
      seen++;
      const body = m[0];
      const check = body.search(/allow\(c, |scanned\(c, /);
      const work = body.search(/await |c\.db|c\.files|change\(|rows\b.*\(c/);
      if (check < 0 || (work >= 0 && work < check)) unchecked.push(`${f} ${m[1]}`);
    }
  }
  assert.deepEqual(unchecked, []);
  assert.ok(seen > 60, `only ${seen} functions found`);
});

test("every action and route takes the caller from the session, never from the browser", () => {
  const entries = Object.keys(source).filter((f) => /^\s*"use server"/.test(source[f]) || /\/route\.ts$/.test(f));
  assert.equal(entries.length, 3, entries.join());
  for (const f of entries) assert.match(source[f], /await ctx\(\)/, f);
  // Next.js renders a page next to its layout, so each page that reads anything asks who is there itself.
  const pages = Object.keys(source).filter((f) => /^app\/.*(page|layout)\.tsx$/.test(f) && /lib\/server\/(?!schema)/.test(source[f]));
  assert.ok(pages.length > 20, pages.join());
  for (const f of pages) assert.match(source[f], /await caller\(locale\)/, f);
});
