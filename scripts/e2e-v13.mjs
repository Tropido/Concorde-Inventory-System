// Write-path checks for V1.3 through the deployed test Worker (ranks, resent and late scans,
// exceptions, counts, service orders, kits, racks).
//   node scripts/e2e-v13.mjs --allow-staging-write
// Cases are independent and run at the same time. Test events are cancelled and test item types
// archived at the end; units and movements stay (append-only).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { act, asRole, form, interlock, ok, redirectOf, refused, scan as send, sql } from "./worker.mjs";

interlock();
const tag = randomUUID().slice(0, 6).toUpperCase();
const [admin, manager, worker, lead] = await Promise.all(["admin", "manager", "worker", "team_lead"].map(asRole));
const [[category], [karim], [zone]] = await Promise.all([
  sql`select id from item_category where code_prefix = 'CHR'`,
  sql`select id from app_user where role = 'worker' and full_name = 'Karim Ayari'`,
  sql`select id from location where code = 'LOC-F'`,
]);
const types = [];
const events = [];
const itemType = async (name, premium = false) => {
  const { id } = ok(await act(manager, "createItemType", { category_id: category.id, name_fr: `E2E ${name} ${tag}`, premium, tracking_mode: "unit", consumable: false, uom: "pc", replacement_value_tnd: 0, repair_cost_tnd: 0, buffer_days_before: 0, buffer_days_after: 0 }));
  types.push(id);
  return id;
};
const unit = async (type, grade) => ok(await act(worker, "receive", type, 1, grade)).codes[0];
const eventFor = async (rank) => {
  const at = await redirectOf(manager, "createEvent", form({ locale: "fr", client: `E2E ${rank} ${tag} ${randomUUID().slice(0, 4)}`, clientType: "particulier", rank, name: `E2E ${tag}`, out: "2030-01-10", date: "2030-01-11", return: "2030-01-12" }));
  assert.match(at ?? "", /\/events\/EVT-/, `event for ${rank}`);
  const [e] = await sql`select id, code, client_id as client from event where code = ${at.split("/").pop()}`;
  events.push(e.id);
  return e;
};
const line = (e, type, quantity = 5) => act(manager, "setLine", e.id, type, quantity);
const state = async (code) => (await sql`select u.status, u.grade, u.event_id, l.code as place from unit u join location l on l.id = u.location_id where u.code = ${code}`)[0];
const move = (who, code, kind, more = {}) => act(who, "move", randomUUID(), code, kind, more);
const pick = (e, code) => move(worker, code, "pick", { event: e.code });
const scan = async (fields) => (await send(worker, karim.id, fields)).json();
const missing = (who, code) => act(who, "removeUnit", form({ id: randomUUID(), unit: code, to: "missing" }));
const openExceptions = async (code) => (await sql`select id from scan_exception where unit_code = ${code} and resolved_at is null`).length;

// One rack for the whole run, used by the count and rack cases.
const addRack = (who) => act(who, "addRack", form({ zone: zone.id, levels: "1", slots: "2", capacity: "24" }));
const newSlot = addRack(manager).then(ok).then(() => sql`select code from location where code like 'LOC-F-R%-L1-S1' order by code desc limit 1`).then(([l]) => l.code);

const cases = {
  "RANK-1 only an admin changes a rank rule": async () => {
    const [rule] = await sql`select max_grade, premium from rank_rule where rank = 'gold'`;
    const set = (who) => act(who, "setRankRule", "gold", rule.max_grade, rule.premium === 1);
    ok(await set(admin));
    refused(await set(manager), "forbidden");
    refused(await set(worker), "forbidden");
  },
  "RANK-2 premium lines need a rank that allows them": async () => {
    const [type, e] = await Promise.all([itemType("premium", true), eventFor("iron")]);
    refused(await line(e, type), "rankPremium");
    ok(await act(manager, "setClientRank", e.client, "gold"));
    ok(await line(e, type));
    // Lowered again after booking: picking still refuses.
    ok(await act(manager, "setClientRank", e.client, "iron"));
    refused(await pick(e, await unit(type, "A")), "rankPremium");
  },
  "RANK-3 picking checks the grade against the rank": async () => {
    const type = await itemType("grades");
    const [a, b, c, silver, diamond, iron] = await Promise.all([unit(type, "A"), unit(type, "B"), unit(type, "C"), eventFor("silver"), eventFor("diamond"), eventFor("iron")]);
    (await Promise.all([silver, diamond, iron].map((e) => line(e, type)))).forEach(ok);
    refused(await pick(silver, c), "rankGrade");
    refused(await pick(diamond, b), "rankGrade");
    ok(await pick(diamond, a));
    ok(await pick(silver, b));
    ok(await pick(iron, c));
  },
  "RANK-4 stock is split by best grades": async () => {
    const type = await itemType("stock");
    await Promise.all(["A", "B", "B", "C"].map((g) => unit(type, g)));
    const [s] = await sql`select total, rentable_a, rentable_ab, rentable from item_stock where item_type_id = ${type}`;
    assert.deepEqual(s, { total: 4, rentable_a: 1, rentable_ab: 3, rentable: 4 });
  },
  "SYNC-1 a resent pick, load or return is a duplicate, not a refusal": async () => {
    const [type, e] = await Promise.all([itemType("replay"), eventFor("iron")]);
    ok(await line(e, type));
    const u = await unit(type, "A");
    for (const [kind, event] of [["pick", e.code], ["dispatch"], ["return"]]) {
      const id = randomUUID();
      const one = { id, unit: u, kind, event };
      assert.deepEqual(await scan(one), { ok: true }, kind);
      assert.deepEqual(await scan({ ...one, replay: 1 }), { ok: true }, `${kind} resent`);
      assert.equal((await sql`select count(*) n from movement where id = ${id}`)[0].n, 1);
    }
    assert.equal((await state(u)).status, "in_inspection");
    assert.equal(await openExceptions(u), 0);
  },
  "SYNC-2 a late scan does not undo a newer move or inspection": async () => {
    const [type, slot] = await Promise.all([itemType("late"), newSlot]);
    const u = await unit(type, "B");
    // Scanned 5 minutes ago on a phone without signal; the unit was received after that.
    refused(await move(worker, u, "put_away", { slot, age: 5 * 60_000 }), "stale");
    assert.equal((await state(u)).place, "LOC-RECEPTION");
    const inspect = (grade, age) => scan({ action: "inspect", unit: u, grade, age });
    assert.deepEqual(await inspect("B", 0), { ok: true });
    assert.deepEqual(await inspect("A", 5 * 60_000), { ok: false, error: "stale" });
    assert.equal((await state(u)).grade, "B");
    // Made after the last known move: accepted although it arrives late.
    ok(await move(worker, u, "put_away", { slot, age: 0 }));
  },
  "MISS-1 only a lead declares a unit missing; it stays on its event and can come back": async () => {
    const [type, e] = await Promise.all([itemType("missing"), eventFor("iron")]);
    ok(await line(e, type));
    const u = await unit(type, "A");
    ok(await pick(e, u));
    ok(await move(worker, u, "dispatch"));
    refused(await missing(worker, u), "forbidden");
    ok(await missing(lead, u));
    const s = await state(u);
    assert.deepEqual([s.status, s.event_id], ["missing", e.id]);
    ok(await move(worker, u, "return"));
    assert.equal((await state(u)).status, "in_inspection");
  },
  "COUNT-1 a count moves what it finds and reports what it does not": async () => {
    const [type, slot] = await Promise.all([itemType("count"), newSlot.then((s) => s.replace("-S1", "-S2"))]);
    const [a, b, c] = await Promise.all([unit(type, "A"), unit(type, "A"), unit(type, "A")]);
    for (const u of [a, b]) ok(await move(worker, u, "put_away", { slot }));
    const id = randomUUID();
    const count = async (key, codes) => ok(await act(worker, "countSlot", key, slot, codes)).count;
    const first = await count(id, [a, c, "CE-XXX-999999"]);
    assert.deepEqual(first, { expected: 2, missing: [b], moved: [c], refused: [{ code: "CE-XXX-999999", reason: "unknownUnit" }] });
    assert.deepEqual(await count(id, []), first, "resent count returns the first result");
    assert.equal(await openExceptions(b), 1);
    assert.deepEqual((await count(randomUUID(), [a, b, c])).missing, []);
    assert.equal(await openExceptions(b), 0, "seen again settles the exception");
  },
  "EXC-1 a refused late scan is reported, only leads settle it": async () => {
    const id = randomUUID();
    const lost = { id, unit: "CE-E2E-000001", kind: "pick", event: "EVT-2030-9999", replay: 1, age: 60_000 };
    assert.deepEqual(await scan(lost), { ok: true, refused: true });
    assert.deepEqual(await scan(lost), { ok: true, refused: true }, "resent");
    const rows = () => sql`select reason, resolved_at from scan_exception where id = ${id}`;
    assert.deepEqual(await rows(), [{ reason: "unknownUnit", resolved_at: null }]);
    const settle = (who) => act(who, "resolveException", form({ exception: id }));
    refused(await settle(worker), "forbidden");
    ok(await settle(lead));
    assert.ok((await rows())[0].resolved_at);
  },
  "SERV-1 a service order takes units out and brings them back with a new grade": async () => {
    const [type, slot] = await Promise.all([itemType("service"), newSlot]);
    const units = await Promise.all([unit(type, "D"), unit(type, "B")]);
    ok(await act(lead, "addProvider", form({ name: `E2E ${tag}`, service: "repair" })));
    const [provider] = await sql`select p.id, l.code as place from provider p join location l on l.id = p.location_id where p.name = ${`E2E ${tag}`}`;
    const id = randomUUID();
    const order = (who, unit) => act(who, "openServiceOrder", form({ id, kind: "repair", unit, provider: provider.id, expected: "2030-01-01", estimate: "20", reason: "E2E" }));
    refused(await order(worker, units), "forbidden");
    refused(await order(lead, [...units, "CE-XXX-999999"]), "unknownUnit");
    ok(await order(lead, units));
    const out = await state(units[0]);
    assert.deepEqual([out.status, out.place], ["in_service", provider.place]);
    refused(await move(worker, units[0], "put_away", { slot }), "inService");
    const rows = await sql`select id from unit where code in ${units}`;
    for (const u of rows) ok(await act(lead, "returnServiceUnit", form({ order: id, unit: u.id, grade: "B" })));
    const back = await state(units[0]);
    assert.deepEqual([back.status, back.grade, back.place], ["available", "B", "LOC-RECEPTION"]);
    assert.ok((await sql`select closed_at from service_order where id = ${id}`)[0].closed_at);
  },
  "KIT-1 reserving a kit adds its components, all or nothing": async () => {
    const [chair, table, premium, e] = await Promise.all([itemType("chair"), itemType("table"), itemType("vip", true), eventFor("iron")]);
    ok(await act(manager, "addKit", form({ name_fr: `E2E ${tag}` })));
    const [kit] = await sql`select id from kit where name_fr = ${`E2E ${tag}`}`;
    const put = async (item, quantity) => ok(await act(manager, "setKitLine", form({ kit: kit.id, item, quantity: String(quantity) })));
    await put(chair, 10);
    await put(table, 1);
    ok(await line(e, chair, 5));
    const reserve = () => act(manager, "reserveKit", form({ event: e.id, kit: kit.id, times: "3" }));
    ok(await reserve());
    const lines = async () => Object.fromEntries((await sql`select item_type_id, quantity from reservation_line where event_id = ${e.id}`).map((l) => [l.item_type_id, l.quantity]));
    assert.deepEqual(await lines(), { [chair]: 35, [table]: 3 });
    await put(premium, 1);
    refused(await reserve(), "rankPremium");
    assert.deepEqual(await lines(), { [chair]: 35, [table]: 3 });
    ok(await act(manager, "archiveKit", form({ kit: kit.id })));
  },
  "RACK-1 managers add a rack with its slots, workers cannot": async () => {
    assert.match(await newSlot, /^LOC-F-R\d\d-L1-S1$/);
    refused(await addRack(worker), "forbidden");
  },
  "RACE-1 two phones scan one unit at once: one place, nothing lost": async () => {
    const [type, one, two] = await Promise.all([itemType("race"), eventFor("iron"), eventFor("iron")]);
    (await Promise.all([line(one, type), line(two, type)])).forEach(ok);
    const u = await unit(type, "A");
    const both = await Promise.all([pick(one, u), pick(two, u)]);
    assert.equal(both.filter((r) => r.ok).length, 1, JSON.stringify(both));
    const s = await state(u);
    assert.equal(s.event_id, both[0].ok ? one.id : two.id);
    assert.equal((await sql`select count(*) n from movement m join unit u on u.id = m.unit_id where u.code = ${u} and m.kind = 'pick'`)[0].n, 1);
  },
};

const results = await Promise.allSettled(Object.values(cases).map((run) => run()));
Object.keys(cases).forEach((name, i) => console.log(results[i].status === "fulfilled" ? `PASS  ${name}` : `FAIL  ${name}: ${results[i].reason.message}`));
if (events.length) await sql`update event set status = 'cancelled' where id in ${events}`;
if (types.length) await sql`update item_type set archived = 1 where id in ${types}`;
const failed = results.filter((r) => r.status === "rejected").length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
