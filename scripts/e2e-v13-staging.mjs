// Staging-only write-path checks for V1.3 (ranks, resent and late scans, exceptions, counts,
// service orders, kits, racks). Same interlock as e2e-v12-staging.mjs.
//   node --env-file=.env.staging.local scripts/e2e-v13-staging.mjs --allow-staging-write
// Cases are independent and run at the same time. Test events are cancelled and test item types
// archived at the end; units and movements stay (append-only).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
if (!process.argv.includes("--allow-staging-write") || !url || !key || url !== process.env.STAGING_SUPABASE_URL) {
  console.error("REFUSED: pass --allow-staging-write with STAGING_SUPABASE_URL === NEXT_PUBLIC_SUPABASE_URL.");
  process.exit(2);
}

const accounts = Object.fromEntries(
  [...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map((m) => [m[1], { email: m[2], password: m[3] }]),
);
const asRole = async (role) => {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword(accounts[role]);
  assert.equal(error, null, `sign-in failed for ${role}: ${error?.message}`);
  return c;
};
const ok = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};
const refused = ({ error }, hint) => assert.equal(error?.hint, hint, `expected ${hint}, got ${error ? `${error.hint} (${error.message})` : "success"}`);

const tag = randomUUID().slice(0, 6).toUpperCase();
const [admin, manager, worker, lead] = await Promise.all(["admin", "manager", "worker", "team_lead"].map(asRole));
const place = (code) => manager.from("location").select("id").eq("code", code).single().then(ok);
const [category, reception, dispatch, eventsPlace, inspection, missing] = await Promise.all([
  manager.from("item_category").select("id").eq("code_prefix", "CHR").single().then(ok),
  ...["RECEPTION", "DISPATCH", "EVENTS", "INSPECTION", "MISSING"].map((c) => place(`LOC-${c}`)),
]);
const types = [];
const events = [];
const itemType = async (name, premium) => {
  const t = ok(await manager.from("item_type").insert({ category_id: category.id, name_fr: `E2E ${name} ${tag}`, premium }).select("id").single());
  types.push(t.id);
  return t.id;
};
const unit = async (type, grade) => ok(await worker.from("unit").insert({ item_type_id: type, location_id: reception.id, grade }).select("id").single()).id;
const eventFor = async (rank) => {
  const client = ok(await manager.from("client").insert({ name: `E2E ${rank} ${tag} ${randomUUID().slice(0, 4)}`, rank }).select("id").single());
  const event = ok(await manager.from("event").insert({ client_id: client.id, name: `E2E ${tag}`, out_date: "2030-01-10", event_date: "2030-01-11", return_date: "2030-01-12" }).select("id").single());
  events.push(event.id);
  return { client: client.id, event: event.id };
};
const line = (event, item_type_id, quantity = 5) => manager.from("reservation_line").insert({ event_id: event, item_type_id, quantity });
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const act = (who, unit_id, kind, to, more = {}) => who.from("movement").insert({ id: randomUUID(), unit_id, kind, to_location_id: to.id, ...more });
const state = async (id) => ok(await manager.from("unit").select("code, status, grade, event_id, location_id").eq("id", id).single());
const pick = (event, unit_id) => worker.from("movement").insert({ id: randomUUID(), unit_id, kind: "pick", to_location_id: dispatch.id, event_id: event });

// One rack for the whole run, used by the count and rack cases.
const newSlot = place("LOC-F").then((zone) => manager.rpc("add_rack", { p_zone: zone.id, p_levels: 1, p_slots: 2, p_capacity: 24 })).then((r) => `${ok(r)}-L1-S1`);

const cases = {
  "RANK-1 only an admin changes a rank rule": async () => {
    const rule = ok(await admin.from("rank_rule").select("*").eq("rank", "gold").single());
    const set = (c) => c.from("rank_rule").update({ max_grade: rule.max_grade, premium: rule.premium }).eq("rank", "gold").select("rank");
    assert.deepEqual((await Promise.all([set(admin), set(manager), set(worker)])).map((r) => ok(r).length), [1, 0, 0]);
  },
  "RANK-2 premium lines need a rank that allows them": async () => {
    const [type, { client, event }] = await Promise.all([itemType("premium", true), eventFor("iron")]);
    refused(await line(event, type), "rankPremium");
    ok(await manager.from("client").update({ rank: "gold" }).eq("id", client));
    ok(await line(event, type));
    // Lowered again after booking: picking still refuses.
    ok(await manager.from("client").update({ rank: "iron" }).eq("id", client));
    refused(await pick(event, await unit(type, "A")), "rankPremium");
  },
  "RANK-3 picking checks the grade against the rank": async () => {
    const type = await itemType("grades", false);
    const [a, b, c, silver, diamond, iron] = await Promise.all([unit(type, "A"), unit(type, "B"), unit(type, "C"), eventFor("silver"), eventFor("diamond"), eventFor("iron")]);
    (await Promise.all([silver, diamond, iron].map((x) => line(x.event, type)))).forEach(ok);
    refused(await pick(silver.event, c), "rankGrade");
    refused(await pick(diamond.event, b), "rankGrade");
    ok(await pick(diamond.event, a));
    ok(await pick(silver.event, b));
    ok(await pick(iron.event, c));
  },
  "RANK-4 stock is split by best grades": async () => {
    const type = await itemType("stock", false);
    await Promise.all(["A", "B", "B", "C"].map((g) => unit(type, g)));
    const s = ok(await manager.from("item_stock").select("total, rentable_a, rentable_ab, rentable").eq("item_type_id", type).single());
    assert.deepEqual(s, { total: 4, rentable_a: 1, rentable_ab: 3, rentable: 4 });
  },
  "SYNC-1 a resent pick, load or return is a duplicate, not a refusal": async () => {
    const [type, { event }] = await Promise.all([itemType("replay", false), eventFor("iron")]);
    ok(await line(event, type));
    const u = await unit(type, "A");
    for (const [kind, to] of [["pick", dispatch], ["dispatch", eventsPlace], ["return", inspection]]) {
      const id = randomUUID();
      const send = () => act(worker, u, kind, to, { id, event_id: kind === "pick" ? event : null, client_time: ago(0) });
      ok(await send());
      assert.equal((await send()).error?.code, "23505", `${kind} resent`);
    }
    assert.equal((await state(u)).status, "in_inspection");
  },
  "SYNC-2 a late scan does not undo a newer move or inspection": async () => {
    const u = await unit(await itemType("late", false), "B");
    // Scanned 5 minutes ago on a phone without signal; the unit was received after that.
    refused(await act(worker, u, "move", dispatch, { client_time: ago(5) }), "stale");
    assert.equal((await state(u)).location_id, reception.id);
    const inspect = (more) => worker.from("inspection").insert({ id: randomUUID(), unit_id: u, grade_after: "B", ...more });
    ok(await inspect({}));
    refused(await inspect({ grade_after: "A", client_time: ago(5) }), "stale");
    assert.equal((await state(u)).grade, "B");
    // Made after the last known move: accepted although it arrives late. (Waits out the 1 minute rule by age only.)
    ok(await act(worker, u, "move", dispatch, { client_time: ago(0) }));
  },
  "MISS-1 only a lead declares a unit missing; it stays on its event and can come back": async () => {
    const [type, { event }] = await Promise.all([itemType("missing", false), eventFor("iron")]);
    ok(await line(event, type));
    const u = await unit(type, "A");
    ok(await pick(event, u));
    ok(await act(worker, u, "dispatch", eventsPlace));
    assert.equal((await act(worker, u, "count_adjust", missing)).error?.code, "42501");
    ok(await act(lead, u, "count_adjust", missing));
    assert.deepEqual([(await state(u)).status, (await state(u)).event_id], ["missing", event]);
    ok(await act(worker, u, "return", inspection));
    assert.equal((await state(u)).status, "in_inspection");
  },
  "COUNT-1 a count moves what it finds and reports what it does not": async () => {
    const [type, slotCode] = await Promise.all([itemType("count", false), newSlot]);
    const slot = await place(slotCode);
    const [here, gone, elsewhere] = await Promise.all([unit(type, "A"), unit(type, "A"), unit(type, "A")]);
    for (const u of [here, gone]) ok(await act(worker, u, "put_away", slot));
    const [a, b, c] = (await Promise.all([here, gone, elsewhere].map(state))).map((x) => x.code);
    const id = randomUUID();
    const count = (p_id, codes) => worker.rpc("count_slot", { p_id, p_slot: slotCode, p_codes: codes }).then(ok);
    const first = await count(id, [a, c, "CE-XXX-999999"]);
    assert.deepEqual(first, { expected: 2, missing: [b], moved: [c], refused: [{ code: "CE-XXX-999999", reason: "unknownUnit" }] });
    assert.deepEqual(await count(id, []), first, "resent count returns the first result");
    const open = async () => ok(await lead.from("scan_exception").select("id").eq("unit_code", b).is("resolved_at", null)).length;
    assert.equal(await open(), 1);
    assert.deepEqual((await count(randomUUID(), [a, b, c])).missing, []);
    assert.equal(await open(), 0, "seen again settles the exception");
  },
  "EXC-1 workers report exceptions, only leads settle them": async () => {
    const id = randomUUID();
    ok(await worker.from("scan_exception").insert({ id, kind: "sync", unit_code: "CE-E2E-000001", reason: "stale", detail: { action: "pick" } }));
    const settle = async (c) => c.from("scan_exception").update({ resolved_at: new Date().toISOString(), resolved_by: (await c.auth.getUser()).data.user.id }).eq("id", id).select("id");
    assert.equal(ok(await settle(worker)).length, 0);
    assert.equal(ok(await settle(lead)).length, 1);
  },
  "SERV-1 a service order takes units out and brings them back with a new grade": async () => {
    const type = await itemType("service", false);
    const units = await Promise.all([unit(type, "D"), unit(type, "B")]);
    const codes = (await Promise.all(units.map(state))).map((x) => x.code);
    const provider = ok(await lead.from("provider").insert({ name: `E2E ${tag}`, service: "repair" }).select("id, location_id").single());
    const id = randomUUID();
    const order = { p_id: id, p_kind: "repair", p_units: codes, p_provider: provider.id, p_expected: "2030-01-01", p_estimate: 20, p_reason: "E2E" };
    assert.equal((await worker.rpc("open_service_order", order)).error?.code, "42501");
    refused(await lead.rpc("open_service_order", { ...order, p_units: [...codes, "CE-XXX-999999"] }), "unknownUnit");
    ok(await lead.rpc("open_service_order", order));
    assert.deepEqual([(await state(units[0])).status, (await state(units[0])).location_id], ["in_service", provider.location_id]);
    refused(await act(worker, units[0], "move", dispatch), "inService");
    for (const [u, g] of [[units[0], "B"], [units[1], "B"]]) ok(await lead.rpc("return_service_unit", { p_order: id, p_unit: u, p_grade: g }));
    const back = await state(units[0]);
    assert.deepEqual([back.status, back.grade, back.location_id], ["available", "B", reception.id]);
    assert.ok(ok(await lead.from("service_order").select("closed_at").eq("id", id).single()).closed_at);
  },
  "KIT-1 reserving a kit adds its components, all or nothing": async () => {
    const [chair, table, premium, { event }] = await Promise.all([itemType("chair", false), itemType("table", false), itemType("vip", true), eventFor("iron")]);
    const kit = ok(await manager.from("kit").insert({ name_fr: `E2E ${tag}` }).select("id").single());
    ok(await manager.from("kit_line").insert([{ kit_id: kit.id, item_type_id: chair, quantity: 10 }, { kit_id: kit.id, item_type_id: table, quantity: 1 }]));
    ok(await line(event, chair, 5));
    const reserve = () => manager.rpc("reserve_kit", { p_event: event, p_kit: kit.id, p_times: 3 });
    ok(await reserve());
    const lines = async () => Object.fromEntries(ok(await manager.from("reservation_line").select("item_type_id, quantity").eq("event_id", event)).map((l) => [l.item_type_id, l.quantity]));
    assert.deepEqual(await lines(), { [chair]: 35, [table]: 3 });
    ok(await manager.from("kit_line").insert({ kit_id: kit.id, item_type_id: premium, quantity: 1 }));
    refused(await reserve(), "rankPremium");
    assert.deepEqual(await lines(), { [chair]: 35, [table]: 3 });
    ok(await manager.from("kit").update({ archived: true }).eq("id", kit.id));
  },
  "RACK-1 managers add a rack with its slots, workers cannot": async () => {
    assert.match(await newSlot, /^LOC-F-R\d\d-L1-S1$/);
    const zone = await place("LOC-F");
    assert.ok((await worker.rpc("add_rack", { p_zone: zone.id, p_levels: 1, p_slots: 1, p_capacity: 1 })).error);
  },
};

const results = await Promise.allSettled(Object.values(cases).map((run) => run()));
Object.keys(cases).forEach((name, i) => console.log(results[i].status === "fulfilled" ? `PASS  ${name}` : `FAIL  ${name}: ${results[i].reason.message}`));
await Promise.all([
  manager.from("event").update({ status: "cancelled" }).in("id", events),
  manager.from("item_type").update({ archived: true }).in("id", types),
]);
const failed = results.filter((r) => r.status === "rejected").length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
