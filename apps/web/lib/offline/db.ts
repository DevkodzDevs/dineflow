/**
 * IndexedDB, no dependencies. Three stores:
 *   outbox — writes waiting for a connection, oldest first
 *   cache  — the last good answer for any query, so a screen opens with real data offline
 *   meta   — sync bookkeeping (last successful flush, last reconcile)
 */
const DB = "dineflow", VERSION = 3;
export type JobKind = "place_order" | "settle_bill" | "generate_bill" | "stock" | "punch" | "item_status" | "kot_status" | "walkin_add" | "walkin_set" | "walkin_hold" | "stock_count" | "hk_status" | "table_status" | "kot_fire" | "bill_settle"
  // 0199 (2026-11-27): the Manual bill, cash in / out, an expense, a room's condition, a cleaning job taken or finished
  | "manual_order" | "cash_move" | "expense_add" | "room_condition" | "clean_take" | "clean_done"
  // 0228 (2026-12-12, B6b): the front desk — a new booking, check-in, check-out with its payments, a folio line
  | "booking_new" | "check_in" | "check_out" | "folio_charge"
  // 0240 (2026-12-17): a staff badge punch (a labour badge is "punch"), a table booking taken / seated / done / cancelled, a room move
  | "staff_punch" | "reservation_add" | "reservation_set" | "booking_move"
  // 0243 (2026-12-17): a restaurant order posted to a checked-in stay
  | "room_post"
  // 0250 (2026-12-27): goods that came or a pantry list, and an order received
  | "pantry_add" | "pantry_receive";
/**
 * A queued write. `held` is set when the outbox has given up trying on its own: the job stays in
 * the store, stops being retried, and waits for a person to send it again or throw it away. It is
 * never removed without either succeeding or somebody deciding — an order taken from a guest is
 * not something software should discard quietly.
 */
/** `outlet`: the outlet the write was made in (0106) — it is only ever sent while this device is in that outlet. */
/** `show` (2026-11-22, offline Step 2): what the screens draw for this job while it waits — an order's dishes with their names
 *  and prices, a payment's total. Never sent. lib/offline/local.ts reads it. */
export type Job = { id: string; kind: JobKind; args: Record<string, unknown>; at: number; tries: number; error?: string; label: string; nextTry?: number; held?: boolean; heldAt?: number; outlet?: string; show?: unknown };
export type Cached<T> = { v: T; at: number };

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("no indexeddb"));
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ["outbox", "cache", "meta"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, s === "outbox" ? { keyPath: "id" } : undefined); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
}
const tx = async <T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const d = await open();
  return new Promise((res, rej) => { const t = d.transaction(store, mode); const rq = fn(t.objectStore(store)); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
};
export const putJob = (j: Job) => tx("outbox", "readwrite", (s) => s.put(j));
export const delJob = (id: string) => tx("outbox", "readwrite", (s) => s.delete(id));
export const allJobs = async (): Promise<Job[]> => { try { return await tx<Job[]>("outbox", "readonly", (s) => s.getAll() as IDBRequest<Job[]>); } catch { return []; } };
export const cacheSet = (k: string, v: unknown) => tx("cache", "readwrite", (s) => s.put({ v, at: Date.now() } as Cached<unknown>, k)).catch(() => {});
export const cacheGet = async <T>(k: string): Promise<Cached<T> | null> => { try { return (await tx<Cached<T> | undefined>("cache", "readonly", (s) => s.get(k) as IDBRequest<Cached<T> | undefined>)) ?? null; } catch { return null; } };
export const metaSet = (k: string, v: unknown) => tx("meta", "readwrite", (s) => s.put(v, k)).catch(() => {});
export const metaGet = async <T>(k: string): Promise<T | null> => { try { return (await tx<T | undefined>("meta", "readonly", (s) => s.get(k) as IDBRequest<T | undefined>)) ?? null; } catch { return null; } };
