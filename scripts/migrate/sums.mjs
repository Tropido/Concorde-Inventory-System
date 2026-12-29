// node scripts/migrate/sums.mjs <backup name> <d1 database> [--production]
// The same business totals counted on both sides: from the export in JavaScript, from D1 in SQL.
import { backup } from "./common.mjs";
import { config, copyOf } from "./d1.mjs";

const [name, db] = process.argv.slice(2);
const { tables } = backup(name);
const T = (t) => tables[`public.${t}`];
const by = (rows, key, value = () => 1) => rows.reduce((m, r) => m.set(key(r), (m.get(key(r)) ?? 0) + value(r)), new Map());
const event = new Map(T("event").map((e) => [e.id, e]));
const milli = (v) => (v === null ? 0 : Number(v.replace(".", "")));
const SUMS = {
  "units per status": [by(T("unit"), (u) => u.status), "select status k, count(*) n from unit group by 1"],
  "units per grade": [by(T("unit"), (u) => u.grade), "select grade k, count(*) n from unit group by 1"],
  "units per location": [by(T("unit"), (u) => u.location_id), "select location_id k, count(*) n from unit group by 1"],
  "stock per item type": [by(T("unit").filter((u) => !["transformed", "written_off"].includes(u.status)), (u) => u.item_type_id), "select item_type_id k, total n from item_stock where total > 0"],
  "open events, reserved pieces": [by(T("reservation_line").filter((l) => !["closed", "cancelled"].includes(event.get(l.event_id).status)), (l) => l.event_id, (l) => Number(l.quantity)),
    "select l.event_id k, sum(l.quantity) n from reservation_line l join event e on e.id = l.event_id where e.status not in ('closed', 'cancelled') group by 1"],
  "movements per kind": [by(T("movement"), (m) => m.kind), "select kind k, count(*) n from movement group by 1"],
  "events per status": [by(T("event"), (e) => e.status), "select status k, count(*) n from event group by 1"],
  "deposits in millimes": [by(T("event"), () => "all", (e) => milli(e.deposit_tnd)), "select 'all' k, sum(deposit_millimes) n from event having count(*) > 0"],
  "charged damages in millimes": [by(T("damage_record"), () => "all", (d) => milli(d.charged_tnd)), "select 'all' k, coalesce(sum(charged_millimes), 0) n from damage_record having count(*) > 0"],
  "catalogue value in millimes": [by(T("item_type"), () => "all", (t) => milli(t.replacement_value_tnd)), "select 'all' k, sum(replacement_value_millimes) n from item_type having count(*) > 0"],
};
let bad = 0;
const copy = await copyOf(db, config(process.argv.includes("--production")));
for (const [label, [want, sql]] of Object.entries(SUMS)) {
  const got = new Map(copy.prepare(sql).all().map((r) => [r.k, r.n]));
  const ok = got.size === want.size && [...want].every(([k, n]) => got.get(k) === n);
  if (!ok) bad++;
  console.log(ok ? "same     " : "DIFFERENT", label, `(${want.size} groups, total ${[...want.values()].reduce((a, b) => a + b, 0)})`);
}
console.log(bad ? `${bad} totals differ` : "ALL TOTALS SAME");
process.exitCode = bad ? 1 : 0;
