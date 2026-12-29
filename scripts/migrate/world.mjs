// One small warehouse in both databases: the old one (PGlite with the old migrations, functions and
// policies) and D1. The parity test does the same things in both and compares every row.
import { TABLES } from "../../lib/server/schema.ts";
import { insertRows, testBindings } from "../../lib/server/testing.mjs";
import fr from "../../messages/fr.json" with { type: "json" };
import { COUNTERS, ORDER, columnsOf, convert, logins } from "./mapping.mjs";
import { migrate, oldDb } from "./old-db.mjs";
import { readSchema } from "./pg-schema.mjs";

export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const USERS = { admin: id(1), manager: id(2), team_lead: id(3), worker: id(4), viewer: id(5), inactive: id(6), nobody: null };
const HASH = `$2a$10$${"x".repeat(53)}`; // the shape of a bcrypt hash, of no password

const SEED = `
insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
  select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, r || '@example.test', '${HASH}', now(), jsonb_build_object('full_name', r)
  from unnest(array['admin', 'manager', 'team_lead', 'worker', 'viewer', 'inactive']) with ordinality x (r, n);
update public.app_user set role = full_name::public.app_role where full_name <> 'inactive';
update public.app_user set role = 'admin', active = false where full_name = 'inactive';
insert into public.item_category (code_prefix, name_fr) values ('CHR', 'Chaises'), ('MIR', 'Miroirs'), ('TXT', 'Textiles');
insert into public.location (kind, segment, sort) values ('zone', 'A', 1), ('virtual', 'RECEPTION', 10), ('virtual', 'INSPECTION', 11),
  ('virtual', 'WORKSHOP', 13), ('virtual', 'DISPATCH', 14), ('virtual', 'EVENTS', 15), ('virtual', 'MISSING', 16), ('virtual', 'WRITTENOFF', 17);
insert into public.location (parent_id, kind, segment, sort) select id, 'rack', 'R01', 1 from public.location where code = 'LOC-A';
insert into public.location (parent_id, kind, segment, sort) select id, 'level', 'L1', 1 from public.location where code = 'LOC-A-R01';
insert into public.location (parent_id, kind, segment, capacity, sort) select l.id, 'slot', 'S' || s, 3, s from public.location l, generate_series(1, 4) s where l.code = 'LOC-A-R01-L1';
insert into public.item_type (category_id, name_fr, tracking_mode, consumable, premium, length_mm, width_mm, thickness_mm, uom, replacement_value_tnd, repair_cost_tnd, home_location_id, low_stock_threshold)
  select c.id, v.n, v.m::public.tracking_mode, v.m = 'roll', v.p, v.l, v.w, v.t, v.u, v.val, v.rep, (select id from public.location where code = v.home), v.low
  from (values ('CHR', 'chair', 'unit', false, null, null, null, 'pc', 180, 45.5, 'LOC-A-R01-L1-S1', null),
               ('CHR', 'throne', 'unit', true, null, null, null, 'pc', 900, 120, null, null),
               ('MIR', 'mirror', 'material', false, 2400, 1600, 5, 'pc', 1600, 0, null, null),
               ('MIR', 'small mirror', 'material', false, 600, 400, 5, 'pc', 140, 0, null, null),
               ('TXT', 'roll', 'roll', false, null, null, null, 'm', 4.5, 0, null, 30)) v (c, n, m, p, l, w, t, u, val, rep, home, low)
  join public.item_category c on c.code_prefix = v.c;
insert into public.unit (item_type_id, location_id, grade, remaining_length_m)
  select t.id, (select id from public.location where code = 'LOC-RECEPTION'), v.g::public.grade, case when t.name_fr = 'roll' then 10 end
  from (values (1, 'chair', 'A'), (2, 'chair', 'A'), (3, 'chair', 'B'), (4, 'chair', 'C'), (5, 'chair', 'D'), (6, 'chair', 'A'), (7, 'throne', 'A'), (8, 'mirror', 'B'), (9, 'mirror', 'A'), (10, 'roll', 'A')) v (o, t, g)
  join public.item_type t on t.name_fr = v.t order by v.o;
-- The units arrived yesterday, so that a scan made an hour ago is not older than their reception.
alter table public.movement disable trigger user;
update public.movement set server_time = now() - interval '1 day';
alter table public.movement enable trigger user;
`;

/** What the old lib/actions.ts answered for a database error. */
function oldAnswer(err) {
  if (err.hint && err.hint in fr.errors) return err.hint;
  if (err.message.includes("cannot hold units")) return "container";
  if (err.code === "42501") return "forbidden";
  if (err.code === "23505") return "duplicate";
  if (!err.code) throw err;
  return "failed";
}

export async function world() {
  const start = new Date(Date.now() - 1000).toISOString();
  const [pg, d1] = await Promise.all([oldDb().then(async (pg) => (await migrate(pg), pg)), testBindings()]);
  await pg.exec(SEED);
  const q = async (sql, params) => (await pg.query(sql, params)).rows;
  const schema = await readSchema(q);
  const plans = Object.fromEntries(ORDER.map((t) => [t, columnsOf(t, schema)]));
  const oldRows = async (t) => convert(t, await q(`select ${plans[t].map((p) => `${TABLES[t][p.to] === "json" ? `to_jsonb("${p.from}")` : `"${p.from}"`}::text as "${p.from}"`).join(", ")} from public."${t}"`), plans[t]);

  const users = await q("select id::text, email, encrypted_password, email_confirmed_at::text, created_at::text, updated_at::text, banned_until::text, deleted_at::text from auth.users");
  const accounts = logins(users, await q("select id::text, full_name from public.app_user"));
  await insertRows(d1.db, "user", accounts.map((a) => a.user));
  await insertRows(d1.db, "account", accounts.map((a) => a.account));
  for (const t of ORDER) await insertRows(d1.db, t, await oldRows(t));
  for (const [name, seq] of Object.entries(COUNTERS)) {
    const [s] = await q(`select last_value::int as last_value, is_called from ${seq}`);
    await insertRows(d1.db, "counter", [{ name, value: s.is_called ? s.last_value : s.last_value - 1 }]);
  }

  /** Runs SQL as a signed-in user, under the old policies and grants, like one request of the old app. */
  async function old(role, work, keep = true) {
    const undo = new Error("undo");
    let value;
    const numbers = await Promise.all(Object.values(COUNTERS).map(async (s) => [s, ...(await q(`select last_value::text, is_called from ${s}`)).map(Object.values)]));
    // A Postgres sequence keeps the number of a refused action (a gap); the new counter gives it to the next one.
    const restore = () => Promise.all(numbers.map(([s, [value, called]]) => q("select setval($1, $2, $3)", [s, value, called])));
    try {
      await pg.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [USERS[role] ?? ""]);
        await tx.exec(`set local role ${role === "nobody" ? "anon" : "authenticated"}`);
        value = await work(async (sql, ...params) => {
          const r = await tx.query(sql, params);
          return r.rows.length ? r.rows : Array.from({ length: r.affectedRows ?? 0 }, () => ({}));
        });
        if (!keep) throw undo;
      });
    } catch (err) {
      await restore();
      if (err !== undo) return { refused: oldAnswer(err) };
    }
    return value?.refused === "forbidden" ? value : { value };
  }
  /** The staff row is read from the database on every call, as the app does on every request. */
  async function ctx(role, db = d1.db) {
    const row = USERS[role] ? await d1.db.prepare("select * from app_user where id = ?").bind(USERS[role]).first() : null;
    return { db, files: d1.files, me: row?.active ? { ...row, active: true } : null };
  }

  /** The rows only one side has, as "table old|new row". Empty when both databases say the same. */
  async function differences() {
    const [was, is] = await dump();
    return ORDER.flatMap((t) => [["old", was[t], is[t]], ["new", is[t], was[t]]].flatMap(([side, a, b]) => {
      const rest = [...b];
      return a.filter((r) => { const i = rest.indexOf(r); if (i >= 0) rest.splice(i, 1); return i < 0; }).map((r) => `${t} ${side} ${r}`);
    }));
  }
  /** Every row of both sides in one comparable form: codes for generated ids, "now" for times of this run. */
  async function dump() {
    const sides = await Promise.all([
      Promise.all(ORDER.map(oldRows)),
      d1.db.batch(ORDER.map((t) => d1.db.prepare(`select * from "${t}"`))).then((all) => all.map((r) => r.results)),
    ]);
    return sides.map((tables) => {
      const byTable = Object.fromEntries(ORDER.map((t, i) => [t, tables[i]]));
      const names = new Map();
      const label = (t, name) => byTable[t].forEach((r) => names.has(r.id) || r.id.startsWith("00000000-") || names.set(r.id, `<${t} ${name(r)}>`));
      for (const t of ["unit", "location", "event"]) label(t, (r) => r.code);
      label("item_category", (r) => r.code_prefix);
      for (const t of ["item_type", "kit"]) label(t, (r) => r.name_fr);
      for (const t of ["client", "provider"]) label(t, (r) => r.name);
      const known = (x) => names.get(x) ?? x;
      label("reservation_line", (r) => `${known(r.event_id)}${known(r.item_type_id)}`);
      label("kit_line", (r) => `${known(r.kit_id)}${known(r.item_type_id)}`);
      label("damage_record", (r) => `${known(r.event_id)}${known(r.unit_id)}`);
      const plain = (v) => {
        if (Array.isArray(v)) return v.map(plain);
        if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, plain(v[k])]));
        if (typeof v !== "string") return v;
        if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|\+00:00)$/.test(v)) return v > start ? "now" : new Date(v).toISOString();
        return v.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (x) => (x.startsWith("00000000-") ? x : (names.get(x) ?? "<new>")));
      };
      return Object.fromEntries(ORDER.map((t) => [t, byTable[t].map((r) => {
        const row = Object.fromEntries(Object.entries(r).map(([c, v]) => [c, TABLES[t][c] === "json" && v !== null ? JSON.parse(v) : v]));
        if (t === "audit_log") delete row.id;
        return JSON.stringify(plain(row));
      }).sort()]));
    });
  }
  return { pg, q, db: d1.db, files: d1.files, old, ctx, differences, stop: () => Promise.all([pg.close(), d1.stop()]) };
}
