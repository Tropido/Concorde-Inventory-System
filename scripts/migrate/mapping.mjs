// How a Postgres value (as text) becomes a D1 value, and back. Anything not listed here stops the import.
import { ENUMS, TABLES } from "../../lib/server/schema.ts";
import { SCALED } from "../../lib/server/units.ts";

/** Foreign-key order. `parent` tables point to themselves: parents are loaded first. */
export const ORDER = [
  "app_user", "item_category", "location", "item_type", "rank_rule", "client", "event", "reservation_line", "unit", "movement", "inspection",
  "damage_record", "transformation", "label_print_job", "scan_exception", "slot_count", "provider", "service_order", "service_order_unit", "kit", "kit_line", "audit_log",
];
const PARENT = { location: "parent_id", unit: "parent_unit_id" };
export const COUNTERS = { event_code: "public.event_code_seq", provider: "public.provider_seq" };

const exact = (n, what) => {
  if (!Number.isSafeInteger(n)) throw new Error(`${what}: not a safe integer`);
  return n;
};
const timestamp = {
  to(v) {
    const m = v.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?\+00$/);
    if (!m) throw new Error("unexpected timestamp format");
    return `${m[1]}T${m[2]}.${(m[3] ?? "").padEnd(6, "0")}Z`;
  },
  back(v) {
    const [time, fraction] = v.slice(11, -1).split(".");
    const f = fraction.replace(/0+$/, "");
    return `${v.slice(0, 10)} ${time}${f && `.${f}`}+00`;
  },
};
const same = { to: (v) => v, back: (v) => v };
const integer = { to: (v) => exact(Number(v), "integer"), back: String };
const decimal = (digits) => ({
  to(v) {
    const m = v.match(/^(-?)(\d+)\.(\d+)$/);
    if (!m || m[3].length !== digits) throw new Error("unexpected decimal format");
    return exact(Number(m[1] + m[2] + m[3]), "decimal");
  },
  back(v) {
    const s = String(Math.abs(v)).padStart(digits + 1, "0");
    return `${v < 0 ? "-" : ""}${s.slice(0, -digits)}.${s.slice(-digits)}`;
  },
});

/** The plan for one table: [{ from, to, conv }], from the live column types. */
export function columnsOf(table, schema) {
  const enums = new Map(schema.enums.map((e) => [e.name, JSON.parse(e.values)]));
  const mine = TABLES[table];
  if (!mine) throw new Error(`unknown table ${table}`);
  const scaled = Object.entries(SCALED[table] ?? {});
  const plan = schema.columns.filter((c) => c.table === `public.${table}`).map(({ name, type }) => {
    const s = scaled.find(([, [old]]) => old === name);
    const to = s?.[0] ?? name;
    const kind = mine[to];
    if (!kind) throw new Error(`unknown column ${table}.${name}`);
    const base = type.replace(/^public\./, "");
    let conv;
    if (s) {
      if (Number(base.match(/^numeric\(\d+,(\d+)\)$/)?.[1]) !== s[1][1]) throw new Error(`${table}.${name}: ${type}`);
      conv = decimal(s[1][1]);
    } else if (base === "timestamp with time zone") conv = timestamp;
    else if (base === "boolean" && kind === "bool") conv = { to: (v) => ({ true: 1, false: 0 })[v], back: (v) => ["false", "true"][v] };
    else if (["integer", "smallint", "bigint"].includes(base) && kind === "int") conv = integer;
    else if ((base === "jsonb" || base.endsWith("[]")) && kind === "json") conv = same;
    else if (["uuid", "text", "date"].includes(base) && kind === "text") conv = same;
    else if (enums.has(base) && kind === "text") {
      const allowed = ENUMS[`${table}.${to}`] ?? (table === "client" && to === "rank" ? ENUMS["rank_rule.rank"] : []);
      conv = { ...same, to(v) { if (!allowed.includes(v)) throw new Error(`${table}.${name}: unknown value`); return v; } };
    } else throw new Error(`${table}.${name}: no rule for ${type}`);
    return { from: name, to, conv };
  });
  const missing = Object.keys(mine).filter((c) => !plan.some((p) => p.to === c));
  if (missing.length) throw new Error(`${table}: the source has no ${missing.join(", ")}`);
  return plan;
}

export function checkTables(tables) {
  const known = new Set([...ORDER.map((t) => `public.${t}`), "auth.users"]);
  for (const t of Object.keys(tables)) if (!known.has(t)) throw new Error(`unknown table ${t}`);
  for (const t of known) if (!tables[t]) throw new Error(`the source has no ${t}: upgrade it to V1.3 first`);
}

/** Rows ready for D1, parents before children. */
export function convert(table, rows, plan) {
  const out = rows.map((r) => Object.fromEntries(plan.map((p) => {
    const v = r[p.from] === null ? null : p.conv.to(r[p.from]);
    if (v === undefined) throw new Error(`${table}.${p.from}: unexpected value`);
    return [p.to, v];
  })));
  const up = PARENT[table];
  if (!up) return out;
  const done = new Set();
  const sorted = [];
  for (let rest = out; rest.length; ) {
    const ready = rest.filter((r) => !r[up] || done.has(r[up]));
    if (!ready.length) throw new Error(`${table}: a parent is missing`);
    ready.forEach((r) => done.add(r.id));
    sorted.push(...ready);
    rest = rest.filter((r) => !done.has(r.id));
  }
  return sorted;
}

/** Supabase logins as Better Auth rows. */
export function logins(users, staff) {
  const names = new Map(staff.map((s) => [s.id, s.full_name]));
  const t = (v) => (v === null ? null : timestamp.to(v));
  return users.map((u) => {
    if (u.deleted_at) throw new Error("a deleted login needs a decision");
    if (!u.email || !/^\$2[aby]\$\d\d\$.{53}$/.test(u.encrypted_password ?? "")) throw new Error("a login without email or bcrypt password");
    if (!names.has(u.id)) throw new Error("a login without a staff profile");
    return {
      user: { id: u.id, name: names.get(u.id), email: u.email, emailVerified: u.email_confirmed_at ? 1 : 0, image: null, createdAt: t(u.created_at), updatedAt: t(u.updated_at ?? u.created_at), banned_until: t(u.banned_until) },
      account: { id: u.id, accountId: u.id, providerId: "credential", userId: u.id, password: u.encrypted_password, createdAt: t(u.created_at), updatedAt: t(u.updated_at ?? u.created_at) },
    };
  });
}
export const counterValue = (s) => (s.is_called ? Number(s.last_value) : Number(s.last_value) - 1);
