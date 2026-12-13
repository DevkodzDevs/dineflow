import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { baseUrl, boxView, getMachine, listMachines, problemView, reportFrom, settleWake, startMachine, wakeMachine, wakeOutcome, InstaboxError, INSTABOX_URL, type Machine } from "./instabox";

const KEY = "ib_live_0123456789abcdefSECRET";
const now = Date.parse("2026-12-13T12:00:00Z"); const MIN = 60_000;
const node = (ageMs: number | null, online = ageMs != null && ageMs < 3 * MIN) => ({ online, last_seen_at: ageMs == null ? null : new Date(now - ageMs).toISOString() });
const m = (x: Partial<Machine> = {}): Machine => ({ id: "m_1", name: "box", state: "running", ready: true, autoSuspendedAt: null, cooldownUntil: null, ...x });
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const err = (code: string, extra: Record<string, unknown> = {}) => ({ error: { code, message: "words that must never be branched on", requestId: "req_1", retryable: false, ...extra } });

describe("the InstaBox address", () => {
  it("is InstaBox's own — a stub address is honoured only off production", () => {
    expect(baseUrl({ NODE_ENV: "development", INSTABOX_API_URL: "http://localhost:4010/" })).toBe("http://localhost:4010");
    expect(baseUrl({ NODE_ENV: "test", INSTABOX_API_URL: "http://127.0.0.1:4010" })).toBe("http://127.0.0.1:4010");
    expect(baseUrl({ NODE_ENV: "production", INSTABOX_API_URL: "http://localhost:4010" })).toBe(INSTABOX_URL);
    expect(baseUrl({ NODE_ENV: "development" })).toBe("https://api.instabox.sh");
    expect(baseUrl({ NODE_ENV: "development", INSTABOX_API_URL: "javascript:alert(1)" })).toBe(INSTABOX_URL);
  });
});

describe("the calls", () => {
  it("send the key in X-API-Key, GET for reads, with a 10 second timeout, to the machine's own path", async () => {
    const f = vi.fn(async () => reply(200, { id: "m_1", name: "box", state: "suspended", autoSuspendedAt: "2026-12-13T10:00:00Z", runtime: { ready: false } }));
    const got = await getMachine(KEY, "m_1", { fetch: f as unknown as typeof fetch });
    expect(got).toMatchObject({ id: "m_1", state: "suspended", autoSuspendedAt: "2026-12-13T10:00:00Z", ready: false });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.instabox.sh/v1/machines/m_1");
    expect(init.method).toBe("GET"); expect((init.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("wake and start are POSTs to their own paths and hand back the status and body — a 409 is an outcome, not a throw", async () => {
    const f = vi.fn(async () => reply(409, err("machine_cooldown", { retryAfterSeconds: 600, cooldownUntil: "2026-12-13T12:10:00Z" })));
    const w = await wakeMachine(KEY, "m_1", { fetch: f as unknown as typeof fetch });
    expect(w.status).toBe(409);
    await startMachine(KEY, "m_1", { fetch: f as unknown as typeof fetch });
    const calls = f.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([u, i]) => `${i.method} ${u.replace("https://api.instabox.sh", "")}`)).toEqual(["POST /v1/machines/m_1/wake", "POST /v1/machines/m_1/start"]);
  });
  it("the list reads a bare array or an envelope", async () => {
    const a = await listMachines(KEY, { fetch: (async () => reply(200, [{ id: "m_1", name: "a", state: "running" }])) as unknown as typeof fetch });
    const b = await listMachines(KEY, { fetch: (async () => reply(200, { machines: [{ id: "m_2", name: "b", status: "SUSPENDED" }] })) as unknown as typeof fetch });
    expect(a.map((x) => x.id)).toEqual(["m_1"]); expect(b[0]).toMatchObject({ id: "m_2", state: "suspended" });
  });
  it("a path-like machine id never reaches the network", async () => {
    const f = vi.fn();
    await expect(getMachine(KEY, "../../v1/orgs", { fetch: f as unknown as typeof fetch })).rejects.toThrow(/does not look like/);
    await expect(getMachine(KEY, "..", { fetch: f as unknown as typeof fetch })).rejects.toThrow(/does not look like/);
    expect(f).not.toHaveBeenCalled();
  });
  it("copies the Retry-After header into the answer when the body has no seconds", async () => {
    const w = await wakeMachine(KEY, "m_1", { fetch: (async () => reply(429, err("rate_limited"), { "retry-after": "42" })) as unknown as typeof fetch });
    expect(wakeOutcome(w.status, w.body)).toEqual({ wake: "rate_limited", retryAfterSeconds: 42 });
  });
});

describe("failures say one fixed sentence — never the key", () => {
  const run = (f: typeof fetch) => getMachine(KEY, "m_1", { fetch: f }).then(() => null, (e: unknown) => e as InstaboxError);
  it("a refused key, a missing machine, a rate limit, a server error", async () => {
    expect((await run((async () => reply(401, err("invalid_key"))) as unknown as typeof fetch))?.message).toBe("InstaBox refused the key");
    expect((await run((async () => reply(403, err("missing_scope"))) as unknown as typeof fetch))?.kind).toBe("bad_key");
    expect((await run((async () => reply(404, err("not_found"))) as unknown as typeof fetch))?.message).toBe("No machine with that id on this InstaBox account");
    expect((await run((async () => reply(429, err("rate_limited"))) as unknown as typeof fetch))?.kind).toBe("rate_limited");
    expect((await run((async () => reply(503, err("no_capacity"))) as unknown as typeof fetch))?.message).toBe("InstaBox answered 503");
  });
  it("a call that outlasts its timeout is cut off with a plain sentence", async () => {
    const hang = ((_u: string, init: RequestInit) => new Promise((_ok, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason)))) as unknown as typeof fetch;
    const e = await getMachine(KEY, "m_1", { fetch: hang, timeoutMs: 25 }).then(() => null as never, (x: unknown) => x as InstaboxError);
    expect(e).toBeInstanceOf(InstaboxError); expect(e.kind).toBe("timeout"); expect(e.message).toBe("InstaBox did not answer in time");
  });
  it("a dead connection is 'could not be reached'", async () => {
    const e = await run((async () => { throw new TypeError("fetch failed: getaddrinfo ENOTFOUND api.instabox.sh"); }) as unknown as typeof fetch);
    expect(e?.kind).toBe("unreachable"); expect(e?.message).toBe("InstaBox could not be reached");
  });
  it("no error, message, stack line or returned object carries the key — even when InstaBox echoes it back", async () => {
    const echo = (async () => reply(500, { error: { code: "internal", message: `bad header ${KEY}` }, got: KEY })) as unknown as typeof fetch;
    const e = await run(echo);
    expect(JSON.stringify({ m: e?.message, k: e?.kind, n: e?.name })).not.toContain(KEY);
    const w = await wakeMachine(KEY, "m_1", { fetch: echo });
    expect(JSON.stringify(w)).not.toContain(KEY); expect(JSON.stringify(w)).toContain("[key]");
    const boom = (async () => { throw new Error(`could not connect with ${KEY}`); }) as unknown as typeof fetch;
    const e2 = await run(boom);
    expect(e2?.message).not.toContain(KEY);
    const e3 = await getMachine("short", "m_1", { fetch: echo }).then(() => null as never, (x: unknown) => x as InstaboxError);
    expect(e3.message).toBe("InstaBox refused the key");
  });
  it("a report and every view stay free of the key and under 8000 characters", () => {
    const r = reportFrom(boxView(m({ state: "suspended", autoSuspendedAt: "x" }), node(null), now), { wake: "ok" }, null, now);
    expect(JSON.stringify(r)).not.toContain(KEY); expect(JSON.stringify(r).length).toBeLessThan(8000);
    const long = reportFrom(problemView("error", "x".repeat(20000)), { wake: "cooldown", cooldownUntil: "y".repeat(20000) }, "error", now);
    expect(JSON.stringify(long).length).toBeLessThan(8000);
  });
});

describe("what the page is told (boxView)", () => {
  it("running: awake, with the node answering", () => {
    expect(boxView(m(), node(30_000), now)).toMatchObject({ state: "running", canWake: false, canStart: false, nodeSilent: false });
  });
  it("running but the node silent for over 5 minutes, or never seen", () => {
    expect(boxView(m(), node(6 * MIN), now)).toMatchObject({ state: "running", nodeSilent: true });
    expect(boxView(m(), node(null), now).nodeSilent).toBe(true);
    expect(boxView(m(), node(4 * MIN, false), now).nodeSilent).toBe(false);
  });
  it("suspended by itself: asleep, and a wake is allowed", () => {
    expect(boxView(m({ state: "suspended", autoSuspendedAt: "2026-12-13T11:00:00Z" }), node(null), now)).toMatchObject({ state: "asleep", canWake: true, canStart: false });
    expect(boxView(m({ state: "suspending" }), node(null), now)).toMatchObject({ state: "asleep", canWake: true });
  });
  it("suspended with no self-pause mark: paused by hand — Start, never a wake", () => {
    expect(boxView(m({ state: "suspended" }), node(null), now)).toMatchObject({ state: "paused_by_hand", canWake: false, canStart: true });
  });
  it("stopped: Start only", () => {
    expect(boxView(m({ state: "stopped" }), node(null), now)).toMatchObject({ state: "stopped", canWake: false, canStart: true });
    expect(boxView(m({ state: "stopping" }), node(null), now)).toMatchObject({ canStart: false });
  });
  it("a cooldown still running beats everything; one that has ended is ignored", () => {
    const future = new Date(now + 10 * MIN).toISOString();
    expect(boxView(m({ state: "suspended", autoSuspendedAt: "x", cooldownUntil: future }), node(null), now)).toMatchObject({ state: "cooldown", cooldownUntil: future, canWake: false, canStart: false });
    expect(boxView(m({ state: "suspended", autoSuspendedAt: "x", cooldownUntil: new Date(now - MIN).toISOString() }), node(null), now).state).toBe("asleep");
  });
  it("coming up, gone, and not understood", () => {
    for (const s of ["creating", "starting", "resuming"]) expect(boxView(m({ state: s }), node(null), now)).toMatchObject({ state: "starting", canWake: false, canStart: false });
    expect(boxView(null, node(null), now).state).toBe("missing");
    expect(boxView(m({ state: "deleted" }), node(null), now).state).toBe("missing");
    expect(boxView(m({ state: "error" }), node(null), now).state).toBe("unknown");
    expect(boxView(m({ state: "" }), node(null), now).state).toBe("unknown");
  });
});

describe("what a wake or start answer means (wakeOutcome)", () => {
  it("200 is ok", () => expect(wakeOutcome(200, { id: "m_1" })).toEqual({ wake: "ok" }));
  it("409 operation_conflict: still resuming — read again in about 20 seconds", () => {
    expect(wakeOutcome(409, err("operation_conflict", { operationId: "op_1", retryable: true }))).toEqual({ wake: "busy", retryAfterSeconds: 20 });
    expect(wakeOutcome(409, err("operation_conflict", { retryAfterSeconds: 7 }))).toEqual({ wake: "busy", retryAfterSeconds: 7 });
  });
  it("409 machine_cooldown: the time it ends is kept, and it is not retried", () => {
    expect(wakeOutcome(409, err("machine_cooldown", { retryAfterSeconds: 540, cooldownUntil: "2026-12-13T12:09:00Z" }))).toEqual({ wake: "cooldown", retryAfterSeconds: 540, cooldownUntil: "2026-12-13T12:09:00Z" });
  });
  it("409 machine_not_running: paused or stopped by hand", () => expect(wakeOutcome(409, err("machine_not_running"))).toEqual({ wake: "by_hand" }));
  it("429 is rate limited (free: 3 starts a minute), with the wait; a quota is a plain error", () => {
    expect(wakeOutcome(429, err("rate_limited", { retryAfterSeconds: 31 }))).toEqual({ wake: "rate_limited", retryAfterSeconds: 31 });
    expect(wakeOutcome(429, err("quota_exceeded")).wake).toBe("error");
  });
  it("401 and 403 are the key; 404 is a missing machine; the rest is an error", () => {
    expect(wakeOutcome(401, err("invalid_key")).wake).toBe("bad_key"); expect(wakeOutcome(403, null).wake).toBe("bad_key");
    expect(wakeOutcome(404, err("not_found")).wake).toBe("missing");
    expect(wakeOutcome(503, err("no_capacity", { retryAfterSeconds: 60 }))).toEqual({ wake: "error", retryAfterSeconds: 60 });
    expect(wakeOutcome(500, "not json").wake).toBe("error"); expect(wakeOutcome(409, err("max_run_disabled")).wake).toBe("error");
  });
  it("an ok wake that leaves the machine paused or stopped was a by-hand pause", () => {
    expect(settleWake({ wake: "ok" }, boxView(m({ state: "suspended" }), node(null), now))).toEqual({ wake: "by_hand" });
    expect(settleWake({ wake: "ok" }, boxView(m({ state: "stopped" }), node(null), now))).toEqual({ wake: "by_hand" });
    expect(settleWake({ wake: "ok" }, boxView(m(), node(10_000), now))).toEqual({ wake: "ok" });
    expect(settleWake({ wake: "busy", retryAfterSeconds: 20 }, boxView(m({ state: "stopped" }), node(null), now)).wake).toBe("busy");
  });
});

describe("the saved report", () => {
  it("carries the state, the words, the wake and the problem — and the time", () => {
    const r = reportFrom(boxView(m({ state: "suspended", autoSuspendedAt: "x" }), node(null), now), { wake: "busy", retryAfterSeconds: 20 }, null, now);
    expect(r).toMatchObject({ state: "asleep", canWake: true, wake: "busy", retryAfterSeconds: 20, at: "2026-12-13T12:00:00.000Z" });
    expect(reportFrom(problemView("bad_key"), null, "bad_key", now)).toMatchObject({ state: "unknown", label: "Key refused", problem: "bad_key" });
    expect(reportFrom(boxView(m({ state: "suspended", autoSuspendedAt: "x", cooldownUntil: new Date(now + MIN).toISOString() }), node(null), now), { wake: "cooldown" }, null, now).cooldownUntil).toBeTruthy();
  });
});
