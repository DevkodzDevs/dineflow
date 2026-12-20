/**
 * 2026-12-20 — the database down, the internet fine (the owner: "even when the database is down everything must work; keep
 * it on the device and store it again when the database and server are back; otherwise update live"). Before, only a send
 * with no answer at all was kept: a till order sent while the database was down came back as an error and was lost, and the
 * outbox counted each failure as a try — six (about a minute) and every job was held for a person.
 * The real outbox over the stand-in IndexedDB; only the database at the bottom, `fetch` (/api/health) and the worker replaced.
 * The tests run in order: the database goes down part way and comes back at the end, as it does on a device.
 */
import { describe, expect, it, vi } from "vitest";
import type { Job } from "./db";

let dbUp = true;
const DOWN_REPLY = { message: "Could not query the database for the schema cache. Retrying.", code: "PGRST002" };
const sent: string[] = [];
const rpc = async (fn: string) => { sent.push(fn); return dbUp ? { data: fn === "place_order" ? "o-1" : null, error: null } : { data: null, error: DOWN_REPLY }; };
vi.mock("@/lib/supabase/lazy", () => ({ getClient: async () => ({ rpc, from: () => ({}) }) }));
const health = vi.fn(async (u: string) => ({ ok: !u.includes("deep") || dbUp, status: !u.includes("deep") || dbUp ? 200 : 503 }));
vi.stubGlobal("fetch", health);
const posted: unknown[] = [];
vi.stubGlobal("navigator", { onLine: true, serviceWorker: { controller: { postMessage: (m: unknown) => posted.push(m) } } });

const { isDown, answerError, inTime, NO_ANSWER, NO_SERVER } = await import("./down");
const sync = await import("./sync");
const { allJobs, delJob, putJob } = await import("./db");
let s = { online: true, why: null as unknown };
sync.subscribe((x) => { s = x as typeof s; });
const queue = async () => { await putJob({ id: crypto.randomUUID(), kind: "place_order", args: { client_id: "c1" }, at: Date.now(), tries: 0, label: "order" } as Job); };

describe("what counts as down — and what is the server's answer", () => {
  it("down: no answer, the gateway, the database not there, a hang", () => {
    for (const e of [new TypeError("Failed to fetch"), new Error("fetch failed"), { status: 503, message: "" }, { status: 502 },
      { code: "PGRST001", message: "Database client error. Retrying the connection." }, DOWN_REPLY,
      { error: "An invalid response was received from the upstream server" }, "no healthy upstream", new Error(NO_ANSWER),
      new Error("The database did not answer: x"), new Error("An unexpected response was received from the server."),
      { message: "connect ECONNREFUSED 127.0.0.1:54321" }, { code: "53300", message: "too many connections for role" }])
      expect(isDown(e), JSON.stringify(e) ?? String(e)).toBe(true);
  });
  it("not down: refusals, a slow query, a bug, a hidden server error", () => {
    for (const e of ["Table T3 is not free", { message: "permission denied for table orders", code: "42501" },
      { message: "duplicate key value violates unique constraint", code: "23505" }, "short by 20.00 — the bill came to 300.00",
      { message: "canceling statement due to statement timeout", code: "57014" }, new TypeError("x is not a function"),
      new Error("An error occurred in the Server Components render. The specific message is omitted in production builds."), null, ""])
      expect(isDown(e), JSON.stringify(e) ?? String(e)).toBe(false);
  });
  it("answerError reads the { error } the server actions answer with", () => {
    expect(answerError({ error: "no" })).toBe("no");
    expect(answerError({ ok: true })).toBe(null);
    expect(answerError({ error: null })).toBe(null);
    expect(answerError(null)).toBe(null);
  });
  it("inTime: the answer when it comes, NO_ANSWER when it does not", async () => {
    expect(await inTime(Promise.resolve(1), 50)).toBe(1);
    await expect(inTime(new Promise(() => {}), 20)).rejects.toThrow(NO_ANSWER);
  });
});

describe("the database up: everything live, as before", () => {
  it("sendOrQueue sends and keeps nothing; a refusal stays the screen's", async () => {
    const q = vi.fn(queue);
    expect(await sync.sendOrQueue(async () => ({ ok: true }), q)).toEqual({ ok: true });
    expect(await sync.sendOrQueue(async () => ({ error: "Table T3 is not free" }), q)).toEqual({ error: "Table T3 is not free" });
    expect(q).not.toHaveBeenCalled();
    expect(s.online).toBe(true);
  });
  it("a hidden server error with the database up is thrown as before — never kept", async () => {
    const q = vi.fn(queue);
    await expect(sync.sendOrQueue(async () => { throw new Error("An error occurred in the Server Components render."); }, q)).rejects.toThrow();
    expect(q).not.toHaveBeenCalled();
    expect(s.online).toBe(true);
  });
});

describe("the database goes down (the internet fine)", () => {
  it("a write the server answers with 'database not there' is kept on the device, and the app says the server is down", async () => {
    dbUp = false;
    const q = vi.fn(queue);
    expect(await sync.sendOrQueue(async () => ({ error: "An invalid response was received from the upstream server" }), q)).toBe(null);
    expect(q).toHaveBeenCalledTimes(1);
    expect(s).toMatchObject({ online: false, why: "server" });
    expect(posted.at(-1)).toEqual({ df: "down" });   // the worker opens pages from the device while it is down
  });
  it("while it is down, the next write is kept at once — not sent into the outage", async () => {
    const send = vi.fn(async () => ({ ok: true })), q = vi.fn(queue);
    expect(await sync.sendOrQueue(send, q)).toBe(null);
    expect(send).not.toHaveBeenCalled(); expect(q).toHaveBeenCalledTimes(1);
  });
  it("a write that needs the server says the server is not answering — not 'no internet'", async () => {
    expect(await sync.needsLine(async () => ({ ok: true }))).toEqual({ error: NO_SERVER });
  });
  it("the probe keeps the app out while the database is down — the line alone is not enough", async () => {
    for (let i = 0; i < 5; i++) expect(await sync.probeBack()).toBe(false);
    expect(s.online).toBe(false);
    expect(health).toHaveBeenCalledWith("/api/health?deep=1", { cache: "no-store" });
  });
  it("online again (the browser's word) while the database is still down: a hidden server error is kept, because the health check says why", async () => {
    for (const j of await allJobs()) await delJob(j.id);   // nothing for its flush to send: the app stays online for the write
    sync.markReachable(); await new Promise((r) => setTimeout(r, 20));
    expect(s.online).toBe(true);
    const q = vi.fn(queue), send = vi.fn(async () => { throw new Error("An error occurred in the Server Components render."); });
    expect(await sync.sendOrQueue(send, q)).toBe(null);
    expect(send).toHaveBeenCalledTimes(1); expect(q).toHaveBeenCalledTimes(1); expect(s).toMatchObject({ online: false, why: "server" });
  });
  it("a database that hangs: the write is kept after 15 s, the till is not held", async () => {
    for (const j of await allJobs()) await delJob(j.id);
    sync.markReachable(); await new Promise((r) => setTimeout(r, 20));
    expect(s.online).toBe(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });   // only the clock the time limit uses: the stand-in IndexedDB keeps its own
    const q = vi.fn(queue);
    const hang = vi.fn(() => new Promise<never>(() => {}));
    const r = sync.sendOrQueue(hang, q);
    await vi.advanceTimersByTimeAsync(14000); expect(q).not.toHaveBeenCalled();   // still waiting at 14 s
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    expect(await r).toBe(null); expect(hang).toHaveBeenCalledTimes(1); expect(q).toHaveBeenCalledTimes(1);
  });
  it("the outbox meets the outage: no try counted, nothing held, the app out — however long it lasts", async () => {
    for (const j of await allJobs()) await delJob(j.id);
    await putJob({ id: "j1", kind: "cash_move", args: { kind: "in", amount: 100, reason: "float", client_id: "cm1", at: "x" }, at: 1, tries: 0, label: "cash" } as Job);
    for (let round = 0; round < 8; round++) {   // eight rounds: more than the six tries that used to hold the job
      sync.markReachable(); await new Promise((r) => setTimeout(r, 20));
      expect(s.online).toBe(false);
      const [j] = await allJobs();
      expect(j).toMatchObject({ id: "j1", tries: 0 }); expect(j.held).toBeFalsy();
    }
    expect(sent.filter((x) => x === "cash_move").length).toBe(8);
  });
});

describe("the database back", () => {
  it("the probe brings the app back, tells the worker, and the outbox empties itself — once", async () => {
    dbUp = true; sent.length = 0;
    expect(await sync.probeBack()).toBe(true);
    await new Promise((r) => setTimeout(r, 30));
    expect(s).toMatchObject({ online: true, why: null });
    expect(posted.at(-1)).toEqual({ df: "up" });
    expect(await allJobs()).toHaveLength(0);
    expect(sent.filter((x) => x === "cash_move")).toHaveLength(1);
  });
  it("and writes go live again, straight to the database", async () => {
    const q = vi.fn(queue);
    expect(await sync.sendOrQueue(async () => ({ ok: true }), q)).toEqual({ ok: true });
    expect(q).not.toHaveBeenCalled();
  });
});
