// The deployed test Worker, for the end-to-end scripts: signs in, calls its server actions the way the
// browser does, and looks at its database. Needs guides/accounts.local.md (or ACCOUNTS=<path>) and the
// build that is deployed in .next, for the ids of the actions.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { LOCAL, config, query } from "./migrate/d1.mjs";

export const APP = process.env.APP_URL ?? "https://concorde-inventory-d1.yassinebahri-business.workers.dev";
/** For a script that writes: the test Worker, or the same build on this PC with the remote test database, and only when asked. */
export function interlock() {
  if (process.argv.includes("--allow-staging-write") && /^(concorde-inventory-d1\.|localhost$)/.test(new URL(APP).hostname)) return;
  console.error("REFUSED: writes test data. Test Worker only (APP_URL), with --allow-staging-write.");
  process.exit(2);
}
export const accounts = Object.fromEntries(
  [...readFileSync(process.env.ACCOUNTS ?? "guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map((m) => [m[1], { email: m[2], password: m[3] }]),
);

/* ---------------------------------------------------------------- server actions */

let ids;
/** Every server action by name. */
export const actionIds = () =>
  (ids ??= Object.fromEntries(Object.entries(JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")).node).map(([id, a]) => [a.exportedName, id])));

export const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) if (x !== null && x !== undefined) f.append(k, x);
  return f;
};
/** The raw answer to an action. `cookie` is a session from signIn(), or "" for a visitor. */
export function post(cookie, name, ...args) {
  const id = actionIds()[name];
  assert.ok(id, `no action ${name} in this build`);
  const at = args.findIndex((a) => a instanceof FormData);
  let body = JSON.stringify(args.map((a, i) => (i === at ? "$K1" : a === undefined ? "$undefined" : a)));
  if (at >= 0) {
    const fields = new FormData();
    for (const [k, v] of args[at]) fields.append(`_1_${k}`, v);
    fields.append("0", body);
    body = fields;
  }
  // The login page imports lib/actions.ts, so it answers all of them, signed in or not.
  return fetch(`${APP}/fr/login`, { method: "POST", redirect: "manual", body, headers: { "next-action": id, accept: "text/x-component", origin: APP, cookie } });
}
/** What an action returned. */
export async function act(cookie, name, ...args) {
  const r = await post(cookie, name, ...args);
  const row = (await r.text()).match(/^1:(?!E)(.*)$/m)?.[1];
  assert.ok(row, `${name}: no answer (HTTP ${r.status})`);
  return JSON.parse(row, (_, v) => (v === "$undefined" ? undefined : v));
}
/** Where an action that ends on another page went. */
export const redirectOf = async (cookie, name, ...args) => (await post(cookie, name, ...args)).headers.get("x-action-redirect")?.split(";")[0] ?? null;

export async function signIn({ email, password }) {
  const r = await post("", "signIn", form({ email, password, locale: "fr" }));
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  assert.match(cookie, /session_token=./, `sign-in refused: HTTP ${r.status} ${r.headers.get("x-action-redirect")}`);
  return cookie;
}
/** A session of a demo account, kept for the next script: the app allows 30 sign-ins per address in ten minutes. */
const SESSIONS = join(tmpdir(), `${new URL(APP).hostname}-sessions.json`);
const kept = existsSync(SESSIONS) ? JSON.parse(readFileSync(SESSIONS, "utf8")) : {};
export async function asRole(role) {
  if (kept[role] && (await act(kept[role], "lookupCode", "LOC-RECEPTION"))) return kept[role];
  kept[role] = await signIn(accounts[role]);
  writeFileSync(SESSIONS, JSON.stringify(kept), { mode: 0o600 });
  return kept[role];
}

export const ok = (r) => (assert.equal(r?.ok, true, `refused: ${r?.error}`), r);
export const refused = (r, hint) => assert.deepEqual([r?.ok, r?.error], [false, hint]);

/** One scan as the phone sends it. */
export const scan = async (cookie, user, fields) =>
  fetch(`${APP}/api/scan`, { method: "POST", headers: { cookie, origin: APP }, body: form({ id: randomUUID(), user, action: "move", age: 0, ...fields }) });

/* ---------------------------------------------------------------- the test database */

let running = 0;
const waiting = [];
/** sql`select … ${value}` on the test database; a few at a time, each one starts wrangler. */
export async function sql(parts, ...values) {
  const text = parts.reduce((s, p, i) => s + (i ? literal(values[i - 1]) : "") + p, "");
  if (LOCAL) return localRows(text);
  if (running >= 5) await new Promise((r) => waiting.push(r));
  running++;
  try {
    return await query("concorde-inventory-test", text, config(false));
  } finally {
    running--;
    waiting.shift()?.();
  }
}
/** With D1_LOCAL: straight from the file, because several wrangler processes on one folder break it. */
function localRows(text) {
  const folder = join(LOCAL, "v3/d1/miniflare-D1DatabaseObject");
  const db = new DatabaseSync(join(folder, readdirSync(folder).find((f) => /^[0-9a-f]{64}\.sqlite$/.test(f))), { timeout: 5000 });
  try {
    return db.prepare(text).all().map((r) => ({ ...r }));
  } finally {
    db.close();
  }
}
const literal = (v) => (Array.isArray(v) ? `(${v.map(literal)})` : v === null ? "null" : typeof v === "number" ? v : `'${String(v).replaceAll("'", "''")}'`);
