// What only shows on D1: many phones at once, replays, the refusals of the schema, uploads and accounts.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { GRADES } from "../data.ts";
import { createCategory, createItemTypes } from "./catalog.ts";
import { countSlot, reportException } from "./counts.ts";
import { codesOfCut, cutUnit } from "./cuts.ts";
import { Refusal, newId, stamp } from "./db.ts";
import { createEvent, setLine } from "./events.ts";
import { addFile, imageType, openFile } from "./files.ts";
import { inspect } from "./inspections.ts";
import { addRack } from "./locations.ts";
import { move } from "./movements.ts";
import { receive } from "./receive.ts";
import { insertRows, testBindings } from "./testing.mjs";
import { createUser, setUser, verifyPassword } from "./users.ts";

let t, admin, worker, viewer, lead, types;
const S = (n) => `LOC-A-R01-L1-S${n}`;
const rowsOf = async (sql, ...args) => (await t.db.prepare(sql).bind(...args).all()).results;
const one = async (sql, ...args) => Object.values((await rowsOf(sql, ...args))[0])[0];
const outcome = (p) => p.then(() => "ok", (err) => { if (err instanceof Refusal) return err.hint; throw err; });
const tally = (list) => list.reduce((n, x) => ({ ...n, [x]: (n[x] ?? 0) + 1 }), {});
const put = (unit, slot, more) => ({ id: newId(), unit, kind: "put_away", to: slot, client_time: stamp(), ...more });

before(async () => {
  t = await testBindings();
  const at = stamp(Date.now() - 86_400_000);
  const me = (role, n) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, full_name: role, role, language: "fr", phone: null, active: true, created_at: at });
  const staff = ["admin", "worker", "viewer", "team_lead"].map((r, i) => me(r, i + 1));
  await insertRows(t.db, "user", staff.map((s) => ({ id: s.id, name: s.full_name, email: `${s.role}@example.test`, createdAt: at, updatedAt: at })));
  await insertRows(t.db, "app_user", staff.map((s) => ({ ...s, active: 1 })));
  [admin, worker, viewer, lead] = staff.map((s) => ({ db: t.db, files: t.files, me: s }));
  await insertRows(t.db, "counter", [{ name: "event_code", value: 41 }, { name: "provider", value: 0 }]);
  await insertRows(t.db, "rank_rule", [{ rank: "iron", max_grade: "C", premium: 0 }]);
  const place = (code, kind, parent = null) => ({ id: newId(), parent_id: parent, kind, segment: code.split("-").at(-1), code, created_at: at });
  const zone = place("LOC-A", "zone");
  await insertRows(t.db, "location", [zone, ...["RECEPTION", "INSPECTION", "WORKSHOP", "DISPATCH", "EVENTS", "MISSING", "WRITTENOFF"].map((s) => place(`LOC-${s}`, "virtual"))]);
  await addRack(admin, zone.id, 1, 6, 24);
  const chairs = await createCategory(admin, "CHR", { name_fr: "Chaises", name_ar: null, name_en: null, cut_margin_mm: 25, kerf_tenth_mm: 32 });
  const base = { name_ar: null, name_en: null, consumable: false, premium: false, uom: "pc", thickness_mm: null, replacement_value_millimes: 0, repair_cost_millimes: 0, home_location_id: null, buffer_days_before: 0, buffer_days_after: 0, low_stock_threshold_milli: null, public_ref: null, category_id: chairs };
  types = await createItemTypes(admin, [
    { ...base, name_fr: "chair", tracking_mode: "unit", length_mm: null, width_mm: null },
    { ...base, name_fr: "sheet", tracking_mode: "material", length_mm: 1000, width_mm: 1000 },
  ]);
});
after(() => t?.stop());

test("a new category keeps its cutting defaults", async () => {
  assert.deepEqual(await rowsOf("select cut_margin_mm, kerf_tenth_mm from item_category"), [{ cut_margin_mm: 25, kerf_tenth_mm: 32 }]);
});

test("30 phones, 24 places: 24 succeed, 6 are told it is full", async () => {
  const codes = await receive(worker, types[0], 30, "A");
  const got = await Promise.all(codes.map((c) => outcome(move(worker, put(c, S(1))))));
  assert.deepEqual(tally(got), { ok: 24, full: 6 });
  assert.equal(await one("select count(*) from unit u join location l on l.id = u.location_id where l.code = ?", S(1)), 24);
});

test("20 receptions at once take numbers with no gap and no double", async () => {
  const from = await one("select last_number from item_category");
  const codes = (await Promise.all(Array.from({ length: 20 }, () => receive(worker, types[0], 2, "A")))).flat().sort();
  assert.deepEqual(codes, Array.from({ length: 40 }, (_, i) => `CE-CHR-${String(from + 1 + i).padStart(6, "0")}`));
});

test("the same scan sent five times at once is recorded once", async () => {
  const [code] = await receive(worker, types[0], 1, "A");
  const scan = put(code, S(2));
  assert.deepEqual(tally(await Promise.all(Array.from({ length: 5 }, () => outcome(move(worker, scan))))), { ok: 1, duplicate: 4 });
  assert.equal(await one("select count(*) from movement where id = ?", scan.id), 1);
});

test("two phones scan one unit at once: one place, and a history that leads there", async () => {
  const [code] = await receive(worker, types[0], 1, "A");
  assert.deepEqual(await Promise.all([move(worker, put(code, S(3))), move(worker, put(code, S(4)))].map(outcome)), ["ok", "ok"]);
  const [u] = await rowsOf("select id, location_id from unit where code = ?", code);
  const steps = await rowsOf("select from_location_id, to_location_id from movement where unit_id = ? order by server_time, rowid", u.id);
  assert.equal(steps.length, 3);
  assert.equal(steps[2].to_location_id, u.location_id);
  assert.equal(steps[2].from_location_id, steps[1].to_location_id);
});

test("two people cut one sheet: one cut, and its codes for a replay", async () => {
  const [code] = await receive(worker, types[1], 1, "A");
  const plan = { v: 1, sheet: { l: 1000, w: 1000 }, damage: [], rects: [{ x: 0, y: 0, l: 500, w: 1000, use: "offcut" }, { x: 503, y: 0, l: 497, w: 1000, use: "offcut" }] };
  const ids = [newId(), newId()];
  const got = await Promise.all(ids.map((id) => outcome(cutUnit(worker, id, code, structuredClone(plan)))));
  assert.deepEqual(tally(got), { ok: 1, notAvailable: 1 });
  const children = (await rowsOf("select c.code from unit c join unit p on p.id = c.parent_unit_id where p.code = ? order by c.code", code)).map((r) => r.code);
  const done = ids[got.indexOf("ok")];
  assert.deepEqual(await codesOfCut(worker, done), children);
  assert.equal(children.length, 2);
  assert.equal(await outcome(cutUnit(worker, done, code, plan)), "duplicate");
});

const dates = { out_date: "2027-01-01", event_date: "2027-01-02", return_date: "2027-01-03" };
const event = (name) => createEvent(admin, { client: { name: "client", type: "particulier", rank: "iron", phone: null }, name, kind: "wedding", venue: null, city: null, ...dates, deposit_millimes: 0, deposit_received_at: null });
const reserve = async (code, n) => setLine(admin, await one("select id from event where code = ?", code), types[0], n);

test("events take their codes after the last one used, one client for one name", async () => {
  const codes = await Promise.all(["a", "b", "c"].map(event));
  assert.deepEqual(codes.sort(), [42, 43, 44].map((n) => `EVT-${new Date().getUTCFullYear()}-0${n}`));
  assert.equal(await one("select count(*) from client"), 1);
});

test("two events want the last unit: one gets it", async () => {
  const [a, b] = await Promise.all([event("d"), event("e")]);
  await Promise.all([reserve(a, 1), reserve(b, 1)]);
  const [code] = await receive(worker, types[0], 1, "A");
  const pick = (ev) => outcome(move(worker, { id: newId(), unit: code, kind: "pick", to: "LOC-DISPATCH", event: ev }));
  assert.deepEqual(tally(await Promise.all([pick(a), pick(b)])), { ok: 1, notAvailable: 1 });
});

test("ten phones pick for a line of four: four units, never five", async () => {
  const ev = await event("f");
  await reserve(ev, 4);
  const codes = await receive(worker, types[0], 10, "B");
  const got = await Promise.all(codes.map((c) => outcome(move(worker, { id: newId(), unit: c, kind: "pick", to: "LOC-DISPATCH", event: ev }))));
  assert.deepEqual(tally(got), { ok: 4, lineComplete: 6 });
});

test("a queue of 100 offline scans, sent twice: each applied or reported once", async () => {
  const codes = await receive(worker, types[0], 40, "A");
  const made = (i) => stamp(Date.now() + i); // after their reception, in order
  const queue = [
    ...codes.map((c, i) => put(c, S(5), { client_time: made(i) })), // 24 fit
    ...codes.slice(0, 24).map((c, i) => put(c, S(6), { client_time: made(100 + i) })), // all fit
    ...codes.slice(0, 24).map((c, i) => ({ id: newId(), unit: c, kind: "dispatch", to: "LOC-EVENTS", client_time: made(200 + i) })), // never picked
    ...codes.slice(24, 36).map((c, i) => put(c, S(5), { client_time: made(300 + i) })), // now there is room again
  ];
  assert.equal(queue.length, 100);
  const send = async (s) => {
    const r = await outcome(move(worker, s));
    if (r === "ok" || r === "duplicate") return r;
    await reportException(worker, { id: s.id, unit_code: s.unit, detail: { action: s.kind }, reason: r, happened_at: s.client_time });
    return r;
  };
  const run = async () => { const got = []; for (const s of queue) got.push(await send(s)); return tally(got); }; // oldest first, like lib/drain.ts
  assert.deepEqual(await run(), { ok: 60, full: 16, notPicked: 24 });
  const count = () => Promise.all(["movement", "scan_exception", "audit_log"].map((x) => one(`select count(*) from ${x}`)));
  const before = await count();
  assert.equal(before[1], 40);
  // The first slot has room again by now, but a scan filed as refused is not applied behind the team lead's back.
  assert.deepEqual(await run(), { duplicate: 60, full: 16, notPicked: 24 });
  assert.deepEqual(await count(), before);
});

test("a count sent twice gives the same answer and changes nothing", async () => {
  const id = newId();
  const a = await countSlot(worker, id, S(2), []);
  const n = await one("select count(*) from audit_log");
  assert.deepEqual(await countSlot(worker, id, S(2), ["CE-CHR-000001"]), a);
  assert.equal(await one("select count(*) from audit_log"), n);
});

test("history and codes cannot be changed, even by the server's own SQL", async () => {
  const no = async (sql) => assert.rejects(t.db.prepare(sql).run(), /append-only|never|keeps|only go up|reviewed|UNIQUE|needs its cut/, sql);
  await no("update movement set note = 'x'");
  await no("delete from movement");
  await no("insert or replace into movement select * from movement limit 1");
  await no("update audit_log set at = at");
  await no("delete from audit_log");
  await no("delete from unit");
  await no("update unit set code = 'CE-CHR-999999' where rowid = 1");
  await no("delete from location");
  await no("update item_category set last_number = 0");
  await no("update counter set value = 0 where name = 'event_code'");
  await no("delete from transformation");
  assert.equal(await one("select count(*) from _assert"), 0);
});

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array(40).fill(1)]);
test("uploads: role, size, real type, and an existing file is never replaced", async () => {
  const up = (c, folder, path, bytes) => outcome(addFile(c, folder, path, new Blob([bytes], { type: "image/jpeg" })));
  assert.equal(await up(worker, "inspections", "CE-CHR-000001/a.jpg", JPG), "ok");
  assert.equal(await up(worker, "inspections", "CE-CHR-000001/a.jpg", new Uint8Array([...JPG, 9])), "ok"); // sent twice
  assert.equal((await (await openFile(viewer, "inspections/CE-CHR-000001/a.jpg", null)).arrayBuffer()).byteLength, JPG.length);
  assert.equal(await up(viewer, "inspections", "x.jpg", JPG), "forbidden");
  assert.equal(await up(worker, "product-images", "x.jpg", JPG), "forbidden");
  assert.equal(await up(admin, "product-images", "x.jpg", JPG), "ok");
  assert.equal(await up(worker, "cuts", "x.jpg", new TextEncoder().encode("<svg onload=alert(1)>")), "photoTooBig");
  assert.equal(await up(worker, "cuts", "x.jpg", new Uint8Array(1_500_001).fill(0xff)), "photoTooBig");
  assert.equal(await up(worker, "cuts", "../inspections/x.jpg", JPG), "failed");
  assert.equal(await openFile(worker, "secrets/x", null), null);
  await assert.rejects(openFile({ ...viewer, me: null }, "inspections/CE-CHR-000001/a.jpg", null), Refusal);
  assert.equal(imageType(new TextEncoder().encode("RIFF1234WEBPVP8 ")), "image/webp");
});

test("accounts: made by an admin only, and a suspended one has no rights left", async () => {
  const user = { email: "New@Example.test", password: "a good password", name: "New", role: "worker", language: "ar" };
  assert.equal(await outcome(createUser(lead, user)), "forbidden");
  assert.equal(await outcome(createUser(admin, { ...user, password: "short" })), "weakPassword");
  assert.equal(await outcome(createUser(admin, { ...user, password: "é".repeat(37) })), "weakPassword"); // over bcrypt's 72 bytes
  assert.equal(await outcome(createUser(admin, user)), "ok");
  assert.equal(await outcome(createUser(admin, user)), "emailTaken");
  const [row] = await rowsOf("select a.password, s.role, s.active, u.id from user u join account a on a.userId = u.id join app_user s on s.id = u.id where u.email = 'new@example.test'");
  assert.equal(row.role, "worker");
  assert.ok(await verifyPassword({ hash: row.password, password: user.password }));
  assert.ok(!(await verifyPassword({ hash: row.password, password: "another password" })));
  assert.equal(await outcome(setUser(admin, admin.me.id, "viewer", true)), "forbidden");
  const suspended = { ...worker, me: { ...worker.me, active: false } };
  assert.equal(await outcome(receive(suspended, types[0], 1, GRADES[0])), "forbidden");
  assert.equal(await outcome(inspect({ ...worker, me: null }, "CE-CHR-000001", { id: newId(), grade_after: "A" })), "forbidden");
});
