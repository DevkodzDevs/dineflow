import "server-only";

/**
 * InstaBox (instabox.sh) — the small client behind Master control → Data → Cloud Box (0230). A Cloud Box is a cloud Linux
 * machine running the DineFlow data node. It is allowed to pause when idle; DineFlow wakes it only when there is real work
 * (the Wake button, Back up now, the nightly). There is NO keep-awake here: no activity leases, no suspend or stop call.
 *
 * Endpoints used (docs: /v1 REST, header `X-API-Key`):
 *   GET  /v1/machines            the account's machines
 *   GET  /v1/machines/{id}       one machine: `state` (running · suspended · suspending · resuming · starting · stopped …),
 *                                `autoSuspendedAt` (set when it paused ITSELF), `cooldownUntil` (free-plan rest after max-run)
 *   POST /v1/machines/{id}/wake  resume a machine that paused itself; waits up to 45 s; records activity on a running one,
 *                                so the app reads state with GET and wakes only a machine that is not running
 *   POST /v1/machines/{id}/start start a machine that was paused or stopped BY HAND (only an explicit Start does; a wake never
 *                                undoes a manual pause) — called only from the master's Start button, never from a cron
 * Errors are `{error: {code, message, retryable, retryAfterSeconds?, cooldownUntil?}}`; we branch on `code`, never on `message`.
 *
 * The key is never put in an error message, a thrown error, a log line or a returned object: errors are fixed sentences, and
 * anything read from InstaBox is scrubbed of the key before it leaves this file.
 */
export const INSTABOX_URL = "https://api.instabox.sh";
export const CALL_TIMEOUT_MS = 10_000;
/** Wake and start: InstaBox holds the answer up to 45 s while the machine resumes, so these get 50 s. */
export const WAKE_TIMEOUT_MS = 50_000;
/** The node polls every minute; a machine InstaBox calls running whose node has been silent this long is not working. */
export const SILENT_MS = 5 * 60_000;

/** The API address: InstaBox's own — or, off production only, INSTABOX_API_URL (a local stub). Production ignores it. */
export function baseUrl(env: { NODE_ENV?: string; INSTABOX_API_URL?: string } = process.env): string {
  const o = (env.INSTABOX_API_URL ?? "").trim();
  if (env.NODE_ENV !== "production" && /^https?:\/\/[^\s/]+(:\d+)?(\/[^\s]*)?$/i.test(o)) return o.replace(/\/+$/, "");
  return INSTABOX_URL;
}

export type BoxProblem = "bad_key" | "missing" | "timeout" | "unreachable" | "rate_limited" | "error";
/** An error whose message is always one of the fixed sentences below — never the key, never InstaBox's own words. */
export class InstaboxError extends Error {
  constructor(message: string, readonly kind: BoxProblem, readonly status = 0) { super(message); this.name = "InstaboxError"; }
}
const SENTENCE: Record<BoxProblem, string> = {
  bad_key: "InstaBox refused the key",
  missing: "No machine with that id on this InstaBox account",
  timeout: "InstaBox did not answer in time",
  unreachable: "InstaBox could not be reached",
  rate_limited: "InstaBox is limiting how fast this account can start machines — try again in a minute",
  error: "InstaBox could not do that",
};

export type Machine = { id: string; name: string | null; state: string; ready: boolean | null; autoSuspendedAt: string | null; cooldownUntil: string | null };
export type Fetch = typeof fetch;
export type CallOpts = { fetch?: Fetch; timeoutMs?: number };
export type Reply = { status: number; body: unknown };

const KEY = /^[A-Za-z0-9_.-]{16,200}$/;
const ID = /^(?!\.+$)[A-Za-z0-9_.-]{1,80}$/;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Swap every copy of the key in `v` for a marker, however deep — nothing InstaBox echoes can carry it back out. */
function scrub<T>(v: T, key: string): T {
  if (typeof v === "string") return v.split(key).join("[key]") as T;
  if (Array.isArray(v)) return v.map((x) => scrub(x, key)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x, key)])) as T;
  return v;
}

/** One call. HTTP answers (any status) come back as {status, body}; only a timeout or a dead connection throws. */
async function send(key: string, method: "GET" | "POST", path: string, o: CallOpts = {}): Promise<Reply> {
  if (!KEY.test(key)) throw new InstaboxError(SENTENCE.bad_key, "bad_key", 401);
  const f = o.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(`${baseUrl()}${path}`, {
      method, cache: "no-store", signal: AbortSignal.timeout(o.timeoutMs ?? CALL_TIMEOUT_MS),
      headers: { "x-api-key": key, accept: "application/json", ...(method === "POST" ? { "content-type": "application/json" } : {}) },
      ...(method === "POST" ? { body: "{}" } : {}),
    });
  } catch (e) {
    const n = (e as { name?: string })?.name;
    throw n === "TimeoutError" || n === "AbortError" ? new InstaboxError(SENTENCE.timeout, "timeout") : new InstaboxError(SENTENCE.unreachable, "unreachable");
  }
  let body: unknown = null;
  try { body = scrub(await res.json(), key); } catch { body = null; }
  // the Retry-After header carries the same seconds as the body's retryAfterSeconds; fold it in when the body lacks it
  const ra = Number(res.headers?.get?.("retry-after"));
  if (Number.isFinite(ra) && ra > 0) {
    const b = obj(body); const e = obj(b.error);
    if (e.retryAfterSeconds == null && b.retryAfterSeconds == null) body = { ...b, error: { ...e, retryAfterSeconds: ra } };
  }
  return { status: res.status, body };
}

/** A GET that must succeed: the HTTP failures become the fixed sentences. */
async function read(key: string, path: string, o?: CallOpts): Promise<unknown> {
  const r = await send(key, "GET", path, o);
  if (r.status >= 200 && r.status < 300) return r.body;
  if (r.status === 401 || r.status === 403) throw new InstaboxError(SENTENCE.bad_key, "bad_key", r.status);
  if (r.status === 404) throw new InstaboxError(SENTENCE.missing, "missing", r.status);
  if (r.status === 429) throw new InstaboxError(SENTENCE.rate_limited, "rate_limited", r.status);
  throw new InstaboxError(`InstaBox answered ${r.status}`, "error", r.status);
}

/** One machine, from whatever shape the answer takes (`state` or `status`; nested under `machine` is tolerated). */
export function toMachine(raw: unknown): Machine | null {
  const top = obj(raw); const m = top.machine && typeof top.machine === "object" ? obj(top.machine) : top;
  const id = str(m.id) ?? str(m.machineId);
  if (!id) return null;
  return {
    id, name: str(m.name), state: (str(m.state) ?? str(m.status) ?? "").toLowerCase(),
    ready: typeof obj(m.runtime).ready === "boolean" ? (obj(m.runtime).ready as boolean) : null,
    autoSuspendedAt: str(m.autoSuspendedAt), cooldownUntil: str(m.cooldownUntil),
  };
}

export async function listMachines(key: string, o?: CallOpts): Promise<Machine[]> {
  const b = await read(key, "/v1/machines", o);
  const list = Array.isArray(b) ? b : ((): unknown[] => { const x = obj(b); const l = x.machines ?? x.items ?? x.data; return Array.isArray(l) ? l : []; })();
  return list.map(toMachine).filter((m): m is Machine => !!m);
}

export async function getMachine(key: string, id: string, o?: CallOpts): Promise<Machine> {
  if (!ID.test(id)) throw new InstaboxError("That does not look like an InstaBox machine id", "missing", 404);
  const m = toMachine(await read(key, `/v1/machines/${encodeURIComponent(id)}`, o));
  if (!m) throw new InstaboxError("InstaBox's answer could not be read", "error");
  return m;
}

/** Wake: the HTTP answer as it came — 409 and 429 are outcomes (see wakeOutcome), not failures. Throws only on timeout / no connection. */
export async function wakeMachine(key: string, id: string, o?: CallOpts): Promise<Reply> {
  if (!ID.test(id)) throw new InstaboxError("That does not look like an InstaBox machine id", "missing", 404);
  return send(key, "POST", `/v1/machines/${encodeURIComponent(id)}/wake`, { timeoutMs: WAKE_TIMEOUT_MS, ...o });
}

/** Start: for a machine paused or stopped BY HAND. Only ever called from the master's Start button. Same shape as wake. */
export async function startMachine(key: string, id: string, o?: CallOpts): Promise<Reply> {
  if (!ID.test(id)) throw new InstaboxError("That does not look like an InstaBox machine id", "missing", 404);
  return send(key, "POST", `/v1/machines/${encodeURIComponent(id)}/start`, { timeoutMs: WAKE_TIMEOUT_MS, ...o });
}

// ── what the page and the Advisor are told (pure) ──────────────────────────────────────────────────────────────────────

export type BoxState = "running" | "asleep" | "paused_by_hand" | "stopped" | "cooldown" | "starting" | "missing" | "unknown";
export type BoxView = { state: BoxState; label: string; detail: string; cooldownUntil?: string; canWake: boolean; canStart: boolean; nodeSilent: boolean };
type Node = { online: boolean; last_seen_at: string | null };

const view = (state: BoxState, label: string, detail: string, x: Partial<BoxView> = {}): BoxView => ({ state, label, detail, canWake: false, canStart: false, nodeSilent: false, ...x });

/** What InstaBox says about the machine, in the words the page uses. `machine` null = InstaBox has no such machine. */
export function boxView(machine: Machine | null, node: Node, now: number): BoxView {
  if (!machine) return view("missing", "Not found", "This InstaBox account has no machine with that id.");
  const s = machine.state;
  const until = machine.cooldownUntil && Date.parse(machine.cooldownUntil) > now ? machine.cooldownUntil : undefined;
  if (until && s !== "running") return view("cooldown", "Resting", "The free plan rests the machine after a long run. It cannot be woken until the rest ends.", { cooldownUntil: until });
  if (s === "running") {
    const seen = node.last_seen_at ? Date.parse(node.last_seen_at) : NaN;
    const silent = !node.online && (!Number.isFinite(seen) || now - seen > SILENT_MS);
    return view("running", "Awake", silent ? "InstaBox says it is running, but the backup node has not answered for over 5 minutes." : "Running — the backup node can take jobs.", { nodeSilent: silent });
  }
  if (s === "suspended" || s === "suspending") {
    if (s === "suspended" && !machine.autoSuspendedAt) return view("paused_by_hand", "Paused by hand", "Someone paused it on InstaBox. Waking does not undo that — press Start.", { canStart: true });
    return view("asleep", "Asleep", "It paused itself after being idle. DineFlow wakes it when there is work.", { canWake: true });
  }
  if (s === "stopped") return view("stopped", "Stopped", "It was stopped on InstaBox. Only Start brings it back.", { canStart: true });
  if (s === "stopping") return view("stopped", "Stopping", "It is shutting down.");
  if (s === "creating" || s === "starting" || s === "resuming") return view("starting", "Starting", "It is coming up — give it a minute.");
  if (s === "deleting" || s === "deleted") return view("missing", "Deleted", "That machine was deleted on InstaBox.");
  return view("unknown", "Unknown", s ? `InstaBox reports it as "${s.slice(0, 30)}".` : "InstaBox did not say what state it is in.");
}

/** The view when InstaBox could not be read at all. */
export const problemView = (p: BoxProblem, detail = SENTENCE[p]): BoxView =>
  p === "missing" ? view("missing", "Not found", detail) : view("unknown", p === "bad_key" ? "Key refused" : "Not read", detail);

export type WakeKind = "ok" | "busy" | "cooldown" | "by_hand" | "rate_limited" | "bad_key" | "missing" | "error";
export type WakeResult = { wake: WakeKind; retryAfterSeconds?: number; cooldownUntil?: string; already?: boolean };

/** What a wake (or start) answer means. 200 ok · 409 operation_conflict busy (read again in ~20 s) · machine_cooldown cooldown
 *  (do not retry) · machine_not_running by hand (only Start fixes it) · 429 rate limited · 401/403 key · 404 missing. */
export function wakeOutcome(status: number, body: unknown): WakeResult {
  if (status >= 200 && status < 300) return { wake: "ok" };
  const b = obj(body); const e = obj(b.error); const code = str(e.code) ?? str(b.code);
  const ra = Number(e.retryAfterSeconds ?? b.retryAfterSeconds); const retryAfterSeconds = Number.isFinite(ra) && ra > 0 ? Math.round(ra) : undefined;
  const cu = str(e.cooldownUntil) ?? str(b.cooldownUntil);
  if (status === 401 || status === 403) return { wake: "bad_key" };
  if (status === 404) return { wake: "missing" };
  if (code === "machine_cooldown") return { wake: "cooldown", ...(retryAfterSeconds ? { retryAfterSeconds } : {}), ...(cu ? { cooldownUntil: cu } : {}) };
  if (code === "machine_not_running") return { wake: "by_hand" };
  if (code === "operation_conflict") return { wake: "busy", retryAfterSeconds: retryAfterSeconds ?? 20 };
  if (status === 429 && code !== "quota_exceeded") return { wake: "rate_limited", ...(retryAfterSeconds ? { retryAfterSeconds } : {}) };
  return { wake: "error", ...(retryAfterSeconds ? { retryAfterSeconds } : {}) };
}

/** A wake that answered 200 yet left the machine paused or stopped means it was paused or stopped BY HAND. */
export function settleWake(w: WakeResult, after: BoxView): WakeResult {
  return w.wake === "ok" && (after.state === "paused_by_hand" || after.state === "stopped") ? { wake: "by_hand" } : w;
}

export const WAKE_SENTENCE: Record<WakeKind, string> = {
  ok: "Woken.", busy: "It is waking up — read it again in about 20 seconds.", cooldown: "It is resting (free plan) and cannot be woken yet.",
  by_hand: "It was paused or stopped by hand — press Start.", rate_limited: "InstaBox allows only a few starts a minute — try again in a minute.",
  bad_key: "InstaBox refused the key.", missing: "InstaBox has no machine with that id.", error: "InstaBox could not wake it.",
};

/** The small object saved with data_cloudbox_note: what the page and the Advisor read. No key, under 8000 characters. */
export function reportFrom(v: BoxView, wake?: WakeResult | null, problem?: BoxProblem | null, now = Date.now()): Record<string, unknown> {
  const r: Record<string, unknown> = { state: v.state, label: v.label.slice(0, 40), detail: v.detail.slice(0, 300), canWake: v.canWake, canStart: v.canStart, nodeSilent: v.nodeSilent, at: new Date(now).toISOString() };
  if (v.cooldownUntil) r.cooldownUntil = v.cooldownUntil.slice(0, 40);
  if (wake) { r.wake = wake.wake; if (wake.retryAfterSeconds) r.retryAfterSeconds = wake.retryAfterSeconds; if (wake.cooldownUntil && !r.cooldownUntil) r.cooldownUntil = wake.cooldownUntil.slice(0, 40); }
  if (problem) r.problem = problem;
  return r;
}
