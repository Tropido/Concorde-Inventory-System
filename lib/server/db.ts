import type { D1Database, D1PreparedStatement, R2Bucket } from "@cloudflare/workers-types";
import type fr from "../../messages/fr.json";
import { TABLES, type Row } from "./schema.ts";
import { SCALED, fromUnits } from "./units.ts";

export type ErrorKey = keyof typeof fr.errors;
export type Table = keyof typeof TABLES;
export type Staff = Row["app_user"];
/** What every server function works with: the bindings and the staff member asking, read from the database. */
export type Ctx = { db: D1Database; files: R2Bucket; me: Staff | null };

/** A rule said no. `hint` is the message key the app shows; "duplicate" is an action already recorded. */
export class Refusal extends Error {
  hint: ErrorKey | "duplicate";
  constructor(hint: ErrorKey | "duplicate") {
    super(hint);
    this.hint = hint;
  }
}

const ROLES = {
  read: ["admin", "manager", "team_lead", "worker", "viewer"],
  write: ["admin", "manager", "team_lead", "worker"], // scan, move, inspect, print
  lead: ["admin", "manager", "team_lead"], // approve inspections, write-offs, repairs
  manage: ["admin", "manager"], // catalogue, locations, values, events
  admin: ["admin"],
} as const satisfies Record<string, readonly Staff["role"][]>;
export type Right = keyof typeof ROLES;
export const can = (me: Staff | null, right: Right) => !!me?.active && (ROLES[right] as readonly string[]).includes(me.role);
/** Every exported function of lib/server starts with this: D1 has no row-level security behind it. */
export function allow(c: Ctx, right: Right): Staff {
  if (!can(c.me, right)) throw new Refusal("forbidden");
  return c.me!;
}

/* ---------------------------------------------------------------- values */

type Value = string | number | null;
type AnyRow = Record<string, unknown>;
const columns = (t: Table) => Object.entries(TABLES[t]) as [string, "text" | "int" | "bool" | "json"][];
const decode = (kind: string, v: Value) => (v === null ? null : kind === "bool" ? v === 1 : kind === "json" ? JSON.parse(v as string) : v);
const encode = (kind: string, v: unknown): Value => (v === null || v === undefined ? null : kind === "bool" ? (v ? 1 : 0) : kind === "json" ? JSON.stringify(v) : (v as Value));

/** UTC with six decimals, the one timestamp format of the database. */
export const stamp = (at: number | Date = Date.now()) => new Date(at).toISOString().replace("Z", "000Z");
export const newId = () => crypto.randomUUID();

const KEY: Partial<Record<Table, string[]>> = { rank_rule: ["rank"], service_order_unit: ["order_id", "unit_id"], counter: ["name"] };
const keyOf = (t: Table) => KEY[t] ?? ["id"];
const AUDITED = new Set<Table>([
  "app_user", "item_category", "item_type", "location", "unit", "inspection", "label_print_job", "client", "event", "reservation_line",
  "damage_record", "transformation", "scan_exception", "provider", "service_order", "kit", "kit_line",
]);
/** A row as the audit log keeps it: the old column names and decimal values. */
const auditJson = (t: Table, row: AnyRow) =>
  JSON.stringify(Object.fromEntries(columns(t).map(([c]) => {
    const s = SCALED[t]?.[c];
    const v = row[c] ?? null;
    return s ? [s[0], v === null ? null : fromUnits(v as number, s[1])] : [c, v];
  })));

/* ---------------------------------------------------------------- all-or-nothing changes */

export type Query<T extends Table = Table> = { table: T; where: string; args: Value[] };
export const q = <T extends Table>(table: T, where: string, ...args: Value[]): Query<T> => ({ table, where, args });
type Found<Q extends readonly Query[]> = { -readonly [K in keyof Q]: Q[K] extends Query<infer T> ? Row[T][] : never };

/**
 * One change. D1 cannot lock rows while JavaScript decides, so every read is remembered and read again
 * inside the final batch, before the writes: if anything it relied on has changed, the batch rolls
 * back (see _assert) and the change is decided again from the new state.
 */
export class Tx {
  readonly now = stamp();
  #c: Ctx;
  #reads: { sql: string; args: Value[]; seen: string | number | null }[] = [];
  #trips = 0;
  #rows = new Map<string, AnyRow>();
  #writes: ({ table: Table; rows: Value[][] } | { sql: string; args: Value[] })[] = [];
  #audit: Value[][] = [];
  constructor(c: Ctx) {
    this.#c = c;
  }

  async #ask(asked: { sql: string; args: Value[] }[]) {
    this.#trips++;
    const results = await this.#c.db.batch<{ v: string | number | null }>(asked.map((r) => this.#c.db.prepare(`select (${r.sql}) as v`).bind(...r.args)));
    return results.map((r, i) => {
      this.#reads.push({ ...asked[i], seen: r.results[0].v });
      return r.results[0].v;
    });
  }

  /** Rows of whole tables, several questions in one round trip. Changes made in this Tx show on them. */
  async read<const Q extends readonly Query[]>(...qs: Q): Promise<Found<Q>> {
    return (await this.look(qs, []))[0];
  }
  /** The same with single numbers or texts beside them, e.g. `select count(*) from …`. */
  async look<const Q extends readonly Query[]>(qs: Q, values: [sql: string, ...args: Value[]][]): Promise<[rows: Found<Q>, values: Value[]]> {
    const seen = await this.#ask([
      ...qs.map(({ table, where, args }) => {
        const cols = columns(table).map(([c]) => `"${c}"`).join(", ");
        return { sql: `select json_group_array(json_array(${cols})) from (select * from "${table}" where ${where})`, args };
      }),
      ...values.map(([sql, ...args]) => ({ sql, args })),
    ]);
    const found = qs.map(({ table }, i) =>
      (JSON.parse(seen[i] as string) as Value[][]).map((values) => {
        const row = Object.fromEntries(columns(table).map(([c, kind], j) => [c, decode(kind, values[j])]));
        const key = this.#key(table, row);
        if (!this.#rows.has(key)) this.#rows.set(key, row);
        return this.#rows.get(key);
      }),
    );
    return [found as unknown as Found<Q>, seen.slice(qs.length)];
  }

  #key = (table: Table, row: AnyRow) => `${table}/${keyOf(table).map((k) => row[k]).join("/")}`;
  #log(table: Table, action: "insert" | "update" | "delete", row: AnyRow, before: string | null, after: string | null) {
    if (AUDITED.has(table)) this.#audit.push([table, row.id as string, action, before, after, this.#c.me?.id ?? null, this.now]);
  }

  insert<T extends Table>(table: T, row: Row[T]): Row[T] {
    const values = columns(table).map(([c, kind]) => encode(kind, (row as AnyRow)[c]));
    const last = this.#writes.at(-1);
    if (last && "rows" in last && last.table === table) last.rows.push(values);
    else this.#writes.push({ table, rows: [values] });
    this.#rows.set(this.#key(table, row as AnyRow), row as AnyRow);
    this.#log(table, "insert", row as AnyRow, null, auditJson(table, row as AnyRow));
    return row;
  }
  /** `row` must come from read() or insert(); it is changed in place. */
  update<T extends Table>(table: T, row: Row[T], patch: Partial<Row[T]>, audit = true) {
    const before = auditJson(table, row as AnyRow);
    const kinds = Object.fromEntries(columns(table));
    const changed = Object.entries(patch).filter(([c, v]) => encode(kinds[c], v) !== encode(kinds[c], (row as AnyRow)[c]));
    if (changed.length)
      this.#writes.push({
        sql: `update "${table}" set ${changed.map(([c]) => `"${c}" = ?`).join(", ")} where ${keyOf(table).map((k) => `"${k}" = ?`).join(" and ")}`,
        args: [...changed.map(([c, v]) => encode(kinds[c], v)), ...keyOf(table).map((k) => (row as AnyRow)[k] as Value)],
      });
    Object.assign(row, patch);
    if (audit) this.#log(table, "update", row as AnyRow, before, auditJson(table, row as AnyRow));
  }
  delete<T extends "reservation_line" | "kit_line">(table: T, row: Row[T]) {
    this.#writes.push({ sql: `delete from "${table}" where id = ?`, args: [row.id] });
    this.#log(table, "delete", row, auditJson(table, row), null);
  }

  #insertAll(table: string, cols: string[], rows: Value[][]): D1PreparedStatement[] {
    // One bound JSON list per statement, kept well under the 2 MB limit of a value.
    const out: D1PreparedStatement[] = [];
    for (let i = 0; i < rows.length; i += 400)
      out.push(this.#c.db.prepare(`insert into "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) select ${cols.map((_, j) => `value ->> ${j}`).join(", ")} from json_each(?) order by key`).bind(JSON.stringify(rows.slice(i, i + 400))));
    return out;
  }
  /** False when something this change relied on is no longer so. */
  async settle(write: boolean): Promise<boolean> {
    if (write ? !this.#writes.length && !this.#audit.length : this.#trips < 2) return true; // nothing to write, or one consistent look
    const db = this.#c.db;
    const guards = this.#reads.map((r) => db.prepare(`insert into _assert (ok, message) select (${r.sql}) is ?, 'changed'`).bind(...r.args, r.seen));
    const writes = write
      ? [
          ...this.#writes.flatMap((w) => ("rows" in w ? this.#insertAll(w.table, columns(w.table).map(([c]) => c), w.rows) : [db.prepare(w.sql).bind(...w.args)])),
          ...this.#insertAll("audit_log", ["table_name", "row_id", "action", "before", "after", "user_id", "at"], this.#audit),
        ]
      : [];
    try {
      await db.batch([...guards, ...(guards.length ? [db.prepare("delete from _assert")] : []), ...writes]);
      return true;
    } catch (err) {
      if (String(err).includes("assert_failed")) return false;
      throw err;
    }
  }
}

const TRIES = 40;
/** Runs one change to the end. `work` may run several times, so it only talks to `t`. */
export async function change<T>(c: Ctx, work: (t: Tx) => Promise<T>): Promise<T> {
  for (let i = 0; i < TRIES; i++) {
    const t = new Tx(c);
    let out: { value: T } | { refused: Refusal };
    try {
      out = { value: await work(t) };
    } catch (err) {
      if (!(err instanceof Refusal)) throw err;
      out = { refused: err };
    }
    if (await t.settle("value" in out)) {
      if ("refused" in out) throw out.refused;
      return out.value;
    }
    await new Promise((r) => setTimeout(r, Math.random() * 15 * Math.min(i + 1, 10)));
  }
  throw new Error("the database is busy");
}

/** Did the database itself refuse the data (as opposed to being out of reach)? */
export const isConstraint = (err: unknown) => /constraint failed|SQLITE_CONSTRAINT|append-only|FOREIGN KEY/i.test(String(err));
export const isDuplicate = (err: unknown, column: string) => String(err).includes(`UNIQUE constraint failed: ${column}`);

/* ---------------------------------------------------------------- reading for the pages */

/**
 * Rows of a query. A column named "item_type.name_fr" lands in a nested object, which is null when a
 * left join found nothing. `kinds` turns 0/1 and JSON text back into values.
 */
export async function rows<T>(c: Ctx, sql: string, args: Value[] = [], kinds: Record<string, "bool" | "json"> = {}): Promise<T[]> {
  const { results } = await c.db.prepare(sql).bind(...args).all<Record<string, Value>>();
  return results.map((r) => {
    const out: AnyRow = {};
    for (const [name, raw] of Object.entries(r)) {
      const path = name.split(".");
      const last = path.pop()!;
      let at = out;
      for (const p of path) at = (at[p] ??= {}) as AnyRow;
      at[last] = kinds[name] ? decode(kinds[name], raw) : raw;
    }
    const prune = (o: AnyRow): AnyRow | null => {
      for (const [k, v] of Object.entries(o)) if (v && typeof v === "object" && !Array.isArray(v) && !kinds[k]) o[k] = prune(v as AnyRow);
      return Object.values(o).every((v) => v === null) ? null : o;
    };
    for (const [k, v] of Object.entries(out)) if (v && typeof v === "object" && !Array.isArray(v) && !kinds[k]) out[k] = prune(v as AnyRow);
    return out as T;
  });
}
export const first = async <T>(...a: Parameters<typeof rows>) => (await rows<T>(...a))[0] ?? null;
