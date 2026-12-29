// Who may do what, asked directly of the deployed test Worker, past the screens: every server action, the
// scan route, the photos and the pages, as a visitor, with a made-up cookie, as each role and as a
// suspended account. Actions that would create something are only sent by those who must be refused.
//   node scripts/roles-check.mjs --allow-staging-write
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { APP, act, actionIds, asRole, form, interlock, ok, post, scan, signIn, sql } from "./worker.mjs";

interlock();
const id = () => randomUUID();
const tag = id().slice(0, 6).toUpperCase();
const NAME = `ROLES ${tag}`;
const item = { category_id: id(), name_fr: NAME, tracking_mode: "unit", consumable: false, uom: "pc", replacement_value_tnd: 0, repair_cost_tnd: 0, buffer_days_before: 0, buffer_days_after: 0 };
const category = { name_fr: NAME, cut_margin_mm: 10, kerf_mm: 0 };
// [who may, arguments, creates something when allowed]
const ACTIONS = {
  lookupCode: ["read", ["LOC-RECEPTION"]],
  move: ["write", [id(), "CE-ROL-000001", "return"]],
  putAwayMany: ["write", [[{ id: id(), unit: "CE-ROL-000001" }], "LOC-A-R01-L1-S1"]],
  inspect: ["write", [form({ id: id(), unit: "CE-ROL-000001", grade: "B" })]],
  receive: ["write", [id(), 1, "A"]],
  createTestUnit: ["write", [], true],
  cutWithPlan: ["write", [form({ id: id(), parent: "CE-ROL-000001", plan: "{}" })]],
  countSlot: ["write", [id(), "LOC-ROLES", []]],
  consume: ["write", [form({ id: id(), unit: "CE-ROL-000001", metres: "1" })]],
  review: ["lead", [id(), "approved"]],
  resolveException: ["lead", [form({ exception: id() })]],
  removeUnit: ["lead", [form({ id: id(), unit: "CE-ROL-000001", to: "missing" })]],
  addProvider: ["lead", [form({ name: NAME, service: "repair" })], true],
  openServiceOrder: ["lead", [form({ id: id(), kind: "repair", unit: "CE-ROL-000001" })]],
  returnServiceUnit: ["lead", [form({ order: id(), unit: id(), grade: "B" })]],
  setServiceCost: ["lead", [form({ order: id(), cost: "1" })]],
  createEvent: ["manage", [form({ locale: "fr", client: NAME, clientType: "particulier", name: NAME, out: "2031-01-01", date: "2031-01-02", return: "2031-01-03" })], true],
  setLine: ["manage", [id(), id(), 1]],
  setClientRank: ["manage", [id(), "gold"]],
  decideDamage: ["manage", [id(), id(), null]],
  closeEvent: ["manage", [id(), 0]],
  createItemType: ["manage", [item], true],
  updateItemType: ["manage", [id(), item]],
  createCategory: ["manage", [{ ...category, code_prefix: "ZRC" }], true],
  updateCategory: ["manage", [id(), category]],
  importItemTypes: ["manage", [[{ ...item, category_prefix: "CHR" }]], true],
  addKit: ["manage", [form({ name_fr: NAME })], true],
  setKitLine: ["manage", [form({ kit: id(), item: id(), quantity: "1" })]],
  archiveKit: ["manage", [form({ kit: id() })]],
  reserveKit: ["manage", [form({ event: id(), kit: id(), times: "1" })]],
  addRack: ["manage", [form({ zone: id(), levels: "1", slots: "1", capacity: "1" })]],
  setCapacity: ["manage", [form({ location: id(), capacity: "5" })]],
  setRankRule: ["admin", ["gold", "A", false], true],
  createUser: ["admin", [form({ email: `${tag}@concorde-stock.test`, password: id(), name: NAME, role: "admin" })], true],
  setUser: ["admin", [id(), "admin", true]],
};
const RIGHTS = { read: ["viewer", "worker", "team_lead", "manager", "admin"], write: ["worker", "team_lead", "manager", "admin"], lead: ["team_lead", "manager", "admin"], manage: ["manager", "admin"], admin: ["admin"] };

const results = [];
const check = async (name, run) => {
  try {
    results.push(true);
    console.log(`PASS  ${name}  (${await run()})`);
  } catch (err) {
    results[results.length - 1] = false;
    console.log(`FAIL  ${name}: ${err.message.split("\n").slice(0, 12).join(" | ")}`);
  }
};
const pool = async (list, work) => {
  const queue = [...list];
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (queue.length) await work(queue.shift());
  }));
};
const TABLES = ["unit", "movement", "inspection", "transformation", "event", "client", "reservation_line", "damage_record", "item_type", "item_category", "location", "kit", "kit_line", "provider", "service_order", "scan_exception", "slot_count", "app_user", "audit_log"];
const counts = async () => (await sql([TABLES.map((t) => `select '${t}' t, count(*) n from ${t}`).join(" union all ")])).map((r) => `${r.t} ${r.n}`).join(", ");

// A suspended person whose browser still holds a working session cookie.
const admin = await asRole("admin");
const login = { email: `suspended.${tag.toLowerCase()}@concorde-stock.test`, password: id() };
ok(await act(admin, "createUser", form({ ...login, name: `Suspended ${tag}`, role: "admin" })));
const [victim] = await sql`select id from app_user where full_name = ${`Suspended ${tag}`}`;
const suspended = await signIn(login);
assert.ok(await act(suspended, "lookupCode", "LOC-RECEPTION"), "works before the suspension");
ok(await act(admin, "setUser", victim.id, "admin", false));

const cookies = { visitor: "", forged: `__Secure-better-auth.session_token=${id()}.${"A".repeat(43)}%3D`, suspended, admin };
for (const role of ["viewer", "worker", "team_lead", "manager"]) cookies[role] = await asRole(role);
const before = await counts();

await check("every action refuses whoever may not use it, and lets the others in", async () => {
  const missing = Object.keys(actionIds()).filter((a) => !ACTIONS[a] && !["signIn", "signOut"].includes(a));
  assert.deepEqual(missing, [], "actions without a check here");
  const wrong = [];
  let sent = 0;
  await pool(Object.entries(ACTIONS).flatMap(([name, a]) => Object.keys(cookies).map((who) => [name, who, ...a])), async ([name, who, right, args, creates]) => {
    const allowed = RIGHTS[right].includes(who);
    if (allowed && creates) return;
    sent++;
    const r = await post(cookies[who], name, ...args);
    const body = await r.text();
    const row = body.match(/^1:(?!E)(.*)$/m)?.[1] ?? "";
    const refused = name === "createEvent" ? /events\?error=1/.test(r.headers.get("x-action-redirect") ?? "") : name === "lookupCode" ? row === "null" : /"error":"forbidden"/.test(row);
    if (refused === allowed || (!row && name !== "createEvent")) wrong.push(`${name} as ${who}: HTTP ${r.status} ${row.slice(0, 80)}`);
  });
  assert.deepEqual(wrong, []);
  return `${Object.keys(ACTIONS).length} actions, ${sent} calls`;
});
await check("the scan route: signed in, under one's own name, with the right role", async () => {
  const people = Object.fromEntries((await sql`select id, role from app_user where role in ('viewer', 'worker') and active = 1`).map((u) => [u.role, u.id]));
  const [karim] = await sql`select id from app_user where full_name = 'Karim Ayari'`;
  const one = { unit: "CE-ROL-000001", kind: "return" };
  for (const who of ["visitor", "forged", "suspended"]) assert.equal((await scan(cookies[who], karim.id, one)).status, 401, who);
  assert.equal((await scan(cookies.manager, karim.id, one)).status, 409, "someone else's scan");
  assert.deepEqual(await (await scan(cookies.viewer, people.viewer, one)).json(), { ok: false, error: "forbidden" });
  assert.deepEqual(await (await scan(cookies.worker, karim.id, one)).json(), { ok: false, error: "unknownUnit" });
  return "401, 409, forbidden, unknownUnit";
});
await check("photos: staff only, private, nothing outside the folders", async () => {
  const [{ path }] = await sql`select json_extract(photos, '$[0]') path from inspection where json_array_length(photos) > 0 order by created_at desc limit 1`;
  const get = (who, p, headers = {}) => fetch(`${APP}/api/files/${p}`, { headers: { cookie: cookies[who], ...headers }, redirect: "manual" });
  for (const who of ["visitor", "forged", "suspended"]) assert.equal((await get(who, `inspections/${path}`)).status, 401, who);
  for (const who of RIGHTS.read) {
    const r = await get(who, `inspections/${path}`);
    assert.deepEqual([r.status, r.headers.get("cache-control"), r.headers.get("x-content-type-options"), /^image\//.test(r.headers.get("content-type"))], [200, "private, no-cache", "nosniff", true], who);
    assert.equal((await get(who, `inspections/${path}`, { "if-none-match": r.headers.get("etag") })).status, 304, "asked again");
  }
  assert.equal((await get("visitor", `inspections/${path}`, { "if-none-match": "*" })).status, 401, "a visitor with a cached copy");
  for (const p of ["inspections/none.jpg", "other/x.jpg", "__proto__/x", "inspections/..%2F..%2Fx"]) assert.equal((await get("admin", p)).status, 404, p);
  return "401, 200 private, 304, 404";
});
await check("pages: nothing for a visitor, a made-up cookie or a suspended account", async () => {
  const [unit] = await sql`select code from unit order by code limit 1`;
  const [event] = await sql`select code from event order by code limit 1`;
  const PAGES = ["dashboard", "map", "racks", "locations", "catalog", "kits", "events", `events/${event.code}`, `events/${event.code}/report`, "materials", "inspections", "exceptions", "repairs", "labels?codes=CE-CHR-000377", "settings", `units/${unit.code}`, "w", "w/pick", "w/consume", "w/cut", "w/inspect", "w/scan", "w/count"];
  const wrong = [];
  await pool(PAGES.flatMap((p) => ["visitor", "forged", "suspended"].flatMap((who) => [{}, { RSC: "1" }].map((h) => [p, who, h]))), async ([p, who, h]) => {
    const r = await fetch(`${APP}/fr/${p}`, { headers: { cookie: cookies[who], ...h }, redirect: "manual" });
    const body = await r.text();
    // A stream that already started redirects from inside the page; what matters is that no data came with it.
    const toLogin = /\/login/.test(r.headers.get("location") ?? "") || /\/fr\/login/.test(body);
    if (!toLogin || /CE-[A-Z]{3}-\d{6}|EVT-\d{4}-\d+|Chaabane|Ayari|Mansouri/.test(body.replaceAll(p, "").replaceAll(encodeURIComponent(p), ""))) wrong.push(`${p} as ${who}${h.RSC ? " (RSC)" : ""}: HTTP ${r.status}`);
  });
  assert.deepEqual(wrong, []);
  return `${PAGES.length} pages, 3 callers, 2 ways`;
});
await check("sign-up and the login library's own addresses are not reachable", async () => {
  for (const p of ["sign-up/email", "sign-in/email", "get-session", "update-user"]) {
    const r = await fetch(`${APP}/api/auth/${p}`, { method: "POST", headers: { "content-type": "application/json", origin: APP }, body: JSON.stringify({ email: "x@concorde-stock.test", password: id(), name: "x", role: "admin" }), redirect: "manual" });
    assert.equal(r.status, 404, p);
  }
  return "404";
});
await check("nothing was written by all of this", async () => {
  assert.equal(await counts(), before);
  return `${TABLES.length} tables`;
});
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
