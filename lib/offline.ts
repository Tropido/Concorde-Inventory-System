import type { Result, ScanSource } from "@/lib/actions";
import type { Grade, Tag } from "@/lib/data";
import { drain } from "@/lib/drain";

/** One worker action. `id` is its UUID on the server, so sending it twice records it once. */
export type Scan = { id: string; unit: string } & (
  | { action: "move"; kind: "put_away" | "pick" | "dispatch" | "return"; slot?: string; event?: string; source?: ScanSource }
  | { action: "inspect"; grade: Grade; tags: Tag[]; photo?: Blob }
);
type Queued = { seq?: number; user: string; at: number; scan: Scan };

export const PAGES_CACHE = "pages-v1"; // same name in public/sw.js

/* ---------------------------------------------------------------- IndexedDB: one store, in scan order */

let db: Promise<IDBDatabase> | null = null;
const open = () =>
  (db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("concorde", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("scans", { keyPath: "seq", autoIncrement: true });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => {
      db = null;
      reject(r.error);
    };
  }));
async function tx<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) {
  const t = (await open()).transaction("scans", mode);
  const request = work(t.objectStore("scans"));
  return new Promise<T>((resolve, reject) => {
    t.oncomplete = () => resolve(request.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}
// A shared phone keeps each worker's scans apart: they are sent only under their own name.
const mine = async () => (await tx<Queued[]>("readonly", (s) => s.getAll())).filter((q) => q.user === user);

/* ---------------------------------------------------------------- state for the banner */

let user = "";
let state = { pending: 0, refused: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<typeof state>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const queueState = {
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  get: () => state,
};
export const clearRefused = () => set({ refused: 0 });
export async function setUser(id: string) {
  user = id;
  set({ pending: (await mine()).length });
}

/* ---------------------------------------------------------------- sending */

async function post(q: Queued, replay: boolean): Promise<(Result & { refused?: boolean }) | null> {
  const { photo, tags, ...rest } = q.scan as Scan & { photo?: Blob; tags?: Tag[] };
  const form = new FormData();
  Object.entries(rest).forEach(([k, v]) => v != null && form.set(k, String(v)));
  tags?.forEach((x) => form.append("tags", x));
  if (photo) form.append("photos", photo, "photo.jpg");
  form.set("user", q.user);
  form.set("age", String(Date.now() - q.at)); // an age, not a time: a wrong phone clock does not matter
  if (replay) form.set("replay", "1");
  try {
    const r = await fetch("/api/scan", { method: "POST", body: form, signal: AbortSignal.timeout(photo ? 30_000 : 8_000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

let running: Promise<void> | null = null;
/** Sends what is waiting. Safe to call at any time; one run at a time. */
export function sync() {
  return (running ??= (async () => {
    try {
      const queue = await mine();
      if (!queue.length || !navigator.onLine) return;
      const refused = await drain(
        queue,
        async (q) => {
          const r = await post(q, true);
          return !r ? "unreachable" : r.refused ? "refused" : "saved";
        },
        async (q) => {
          await tx("readwrite", (s) => s.delete(q.seq!));
          set({ pending: Math.max(0, state.pending - 1) });
        },
      );
      if (refused) set({ refused: state.refused + refused });
    } finally {
      running = null;
      set({ pending: (await mine()).length });
    }
  })());
}

/**
 * Records a scan now, or keeps it on the phone when the server cannot be reached. A refusal is only
 * returned when the server answered; a queued scan refused later goes to the team lead.
 */
export async function record(scan: Scan): Promise<{ ok: true; queued: boolean } | Extract<Result, { ok: false }>> {
  const q: Queued = { user, at: Date.now(), scan };
  try {
    if (navigator.onLine) {
      await sync(); // older scans first
      if (state.pending === 0) {
        const r = await post(q, false);
        if (r) return r.ok ? { ok: true, queued: false } : r;
      }
    }
    await tx("readwrite", (s) => s.add(q));
    set({ pending: state.pending + 1 });
    return { ok: true, queued: true };
  } catch (err) {
    console.error("offline queue", err); // storage blocked or full: say so rather than lose the scan
    return { ok: false, error: "failed" };
  }
}
