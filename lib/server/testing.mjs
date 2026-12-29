// A private D1 and R2 for tests, in memory, with the real schema.
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const DIR = new URL("../../migrations/", import.meta.url);
/** The statements of the schema files; a trigger body stays in one piece. */
export const schemaStatements = () =>
  readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort()
    .flatMap((f) => readFileSync(new URL(f, DIR), "utf8").replace(/--.*$/gm, "").split(/;\s*(?=\n|$)/).map((s) => s.trim()).filter(Boolean))
    .map((s) => (/^create trigger/i.test(s) && !/end$/i.test(s) ? `${s}; end` : s));

// Miniflare's own bindings cost a round trip per prepare() and bind(); this worker takes a whole batch in one.
const WORKER = `export default { async fetch(request, env) {
  const list = await request.json();
  try { return Response.json({ results: await env.DB.batch(list.map((s) => env.DB.prepare(s.sql).bind(...s.args))) }); }
  catch (err) { return Response.json({ error: String(err.message) }); }
} }`;
export async function testBindings() {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: WORKER, d1Databases: ["DB"], r2Buckets: ["FILES"], compatibilityDate: "2026-01-01" }));
  const send = async (list) => {
    if (list.some((s) => s.args.includes(undefined))) throw new Error("D1_TYPE_ERROR: undefined cannot be bound"); // JSON would hide it
    const r = await (await mf.dispatchFetch("http://d1/", { method: "POST", body: JSON.stringify(list) })).json();
    if (r.error) throw new Error(r.error);
    return r.results;
  };
  const statement = (sql, args = []) => {
    const all = async () => (await send([{ sql, args }]))[0];
    return { sql, args, bind: (...a) => statement(sql, a), all, run: all, first: async (c) => { const [row = null] = (await all()).results; return row && c ? row[c] : row; } };
  };
  const db = { prepare: statement, batch: send, exec: () => { throw new Error("not used"); } };
  await db.batch(schemaStatements().map((s) => db.prepare(s)));
  return { db, files: await mf.getR2Bucket("FILES"), stop: () => mf.dispose() };
}

/** Inserts rows as they are stored. */
export const insertRows = (db, table, rows) =>
  rows.length &&
  db.batch(rows.map((r) => {
    const cols = Object.keys(r);
    return db.prepare(`insert into "${table}" (${cols.map((c) => `"${c}"`)}) values (${cols.map(() => "?")})`).bind(...Object.values(r));
  }));

/** The same database, but nothing is ever written: shows who may do something without doing it. */
export function dry(db) {
  const statement = (sql, args = []) => {
    const real = () => db.prepare(sql).bind(...args);
    return { reads: /^\s*(select|with)/i.test(sql), real, bind: (...a) => statement(sql, a), first: (c) => real().first(c), all: () => real().all() };
  };
  return {
    prepare: statement,
    batch: async (list) => (list.every((s) => s.reads) ? db.batch(list.map((s) => s.real())) : []),
  };
}
