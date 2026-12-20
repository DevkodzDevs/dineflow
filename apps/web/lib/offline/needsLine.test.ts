/**
 * 2026-12-20 — no screen falls to "Connection lost" because the line went mid-service. `needsLine` is for a call that needs
 * the line (Recall, Cancel, Move, Close shift…): it says so instead of throwing. `answered` is for a handler that sends both
 * kinds — Housekeeping's, Cleaning's and Work's one `act` carries writes kept on the device (`…Anywhere`) and writes that need
 * the line — so it never refuses up front: the kept write still queues, only a send with no answer is turned into NO_LINE.
 * The tests run in order: the app goes from online to offline part way, as it does on a device.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/lazy", () => ({ getClient: async () => ({ rpc: vi.fn(), from: () => ({}) }) }));
const reload = vi.fn();
vi.stubGlobal("location", { reload });
/* the database up: /api/health?deep=1 answers 200, so an error the server throws is its own, never an outage (2026-12-20) */
vi.stubGlobal("fetch", async () => ({ ok: true, status: 200 }));


const { needsLine, answered, NO_LINE, subscribe } = await import("./sync");
const { UPDATED } = await import("@/lib/reach");
let online = true; subscribe((s) => { online = s.online; });

describe("needsLine and answered, with the line up", () => {
  it("send, and answer with the server's own reply — a refusal included", async () => {
    expect(await needsLine(async () => ({ ok: true }))).toEqual({ ok: true });
    expect(await needsLine(async () => ({ error: "only a manager can cancel a cooking dish" }))).toEqual({ error: "only a manager can cancel a cooking dish" });
    expect(await answered(async () => ({ ok: true }))).toEqual({ ok: true });
    expect(await answered(Promise.resolve({ ok: true, queued: true }))).toEqual({ ok: true, queued: true });   // a promise made already
  });

  it("a tab older than the last deploy is answered, not thrown: it says so and reloads once", async () => {
    vi.useFakeTimers();
    const r = await needsLine(async () => { throw new Error("Server Action \"abc\" was not found on the server"); });
    expect(r).toEqual({ error: UPDATED });
    vi.runAllTimers(); vi.useRealTimers();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(online).toBe(true);
  });

  it("any other throw is an answer too — never the error screen", async () => {
    const r = await answered(async () => { throw Object.assign(new Error("boom"), { digest: "123" }); });
    expect(r).toEqual({ error: "Something went wrong (ref 123) — try again." });
  });
});

describe("the line goes", () => {
  it("answered: a send with no answer says NO_LINE and the app goes offline", async () => {
    expect(await answered(Promise.reject(new TypeError("Load failed")))).toEqual({ error: NO_LINE });
    expect(online).toBe(false);
  });

  it("answered, offline: a write kept on the device is still made — it is not refused up front", async () => {
    const kept = vi.fn(async () => ({ ok: true as const, queued: true as const }));
    expect(await answered(kept)).toEqual({ ok: true, queued: true });
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("needsLine, offline: does not even try, and says it needs the line", async () => {
    const send = vi.fn(async () => ({ ok: true }));
    expect(await needsLine(send)).toEqual({ error: NO_LINE });
    expect(send).not.toHaveBeenCalled();
  });
});
