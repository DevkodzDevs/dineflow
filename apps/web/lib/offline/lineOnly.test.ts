/**
 * 2026-11-30 (launch list B6) — the front desk's writes need the line. Offline, a check-in's server call threw a network
 * error that no handler caught and the screen fell to the error page. lineOnly answers `{ error: NO_LINE }` instead, keeps
 * nothing on the device, and lets a real refusal or a bug through untouched.
 * The tests run in order: the module's online state goes from online to offline part way, as it does on a device.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/lazy", () => ({ getClient: async () => ({ rpc: vi.fn(), from: () => ({}) }) }));
/* the database up: /api/health?deep=1 answers 200, so an error the server throws is its own, never an outage (2026-12-20) */
vi.stubGlobal("fetch", async () => ({ ok: true, status: 200 }));


const { lineOnly, NO_LINE, subscribe, isOnline } = await import("./sync");
const { allJobs } = await import("./db");
let online = true; subscribe((s) => { online = s.online; });

describe("lineOnly", () => {
  it("sends when there is a line, and answers with the server's own reply", async () => {
    expect(isOnline()).toBe(true);
    expect(await lineOnly(async () => ({ ok: true }))).toEqual({ ok: true });
    expect(await lineOnly(async () => ({ error: "Room 101 is not ready" }))).toEqual({ error: "Room 101 is not ready" });
  });

  it("a bug is not taken for the line: it is thrown, and the app stays online", async () => {
    await expect(lineOnly(async () => { throw new TypeError("x.map is not a function"); })).rejects.toThrow("x.map");
    expect(online).toBe(true);
  });

  it("no answer at all (Wi-Fi with no internet): says so, marks the app offline, keeps nothing", async () => {
    const before = (await allJobs()).length;
    const r = await lineOnly(async () => { throw new TypeError("Failed to fetch"); });
    expect(r).toEqual({ error: NO_LINE });
    expect(online).toBe(false);
    expect((await allJobs()).length).toBe(before);
  });

  it("once offline, does not even try", async () => {
    const send = vi.fn(async () => ({ ok: true }));
    expect(await lineOnly(send)).toEqual({ error: NO_LINE });
    expect(send).not.toHaveBeenCalled();
  });
});
