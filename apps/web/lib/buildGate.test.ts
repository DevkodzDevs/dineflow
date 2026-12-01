import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* lib/buildGate.ts reads its own build id at import time, so each test imports a fresh copy with the env set first. The
   browser bits it uses — fetch, location.reload, sessionStorage, dispatchEvent — are stand-ins the test can see. */
type G = { fetch: typeof fetch; location: { reload: () => void }; sessionStorage: Storage; window: { dispatchEvent: (e: Event) => boolean } };
const g = globalThis as unknown as G;
let answerBuild = "A";
const reload = vi.fn();
const events: string[] = [];
const store = new Map<string, string>();

async function fresh(mine: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_BUILD_ID", mine);
  return import("./buildGate");
}
beforeEach(() => {
  answerBuild = "A"; reload.mockReset(); events.length = 0; store.clear();
  g.fetch = vi.fn(async () => new Response(JSON.stringify({ build: answerBuild }), { headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  g.location = { reload };
  g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 } as Storage;
  g.window = { dispatchEvent: (e: Event) => { events.push(e.type); return true; } };
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("a live screen across a deploy (lib/buildGate.ts, 2026-12-01)", () => {
  it("same build: refreshes as before and never reloads", async () => {
    const { refreshUnlessOutdated } = await fresh("A");
    const refresh = vi.fn();
    expect(await refreshUnlessOutdated(refresh)).toBe("refreshed");
    expect(refresh).toHaveBeenCalledTimes(1); expect(reload).not.toHaveBeenCalled();
    expect((g.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("/api/version?build=1");
  });
  it("a new build and nobody busy: no refresh (Next would reload it whole), one deliberate reload instead", async () => {
    const { refreshUnlessOutdated } = await fresh("A"); answerBuild = "B";
    const refresh = vi.fn();
    expect(await refreshUnlessOutdated(refresh)).toBe("reloaded");
    expect(refresh).not.toHaveBeenCalled(); expect(reload).toHaveBeenCalledTimes(1);
  });
  it("a new build while someone works (a ticket, a booking): nothing reloads, the Update banner is asked for", async () => {
    const { refreshUnlessOutdated, markBusy, isBusy } = await fresh("A"); answerBuild = "B";
    markBusy("booking", true); expect(isBusy()).toBe(true);
    const refresh = vi.fn();
    expect(await refreshUnlessOutdated(refresh)).toBe("held");
    expect(refresh).not.toHaveBeenCalled(); expect(reload).not.toHaveBeenCalled(); expect(events).toEqual(["df-check-update"]);
    markBusy("booking", false); expect(isBusy()).toBe(false);
    expect(await refreshUnlessOutdated(refresh)).toBe("reloaded");   // done with the work: now it moves to the new build
  });
  it("busy is per screen: one screen letting go does not clear another's", async () => {
    const { markBusy, isBusy } = await fresh("A");
    markBusy("till", true); markBusy("booking", true); markBusy("booking", false);
    expect(isBusy()).toBe(true); markBusy("till", false); expect(isBusy()).toBe(false);
  });
  it("reloads at most once a minute — a server that keeps answering differently cannot loop", async () => {
    const { refreshUnlessOutdated } = await fresh("A"); answerBuild = "B";
    expect(await refreshUnlessOutdated(vi.fn())).toBe("reloaded");
    expect(await refreshUnlessOutdated(vi.fn())).toBe("held");
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("cannot ask (offline, an error, an old server): refreshes as before", async () => {
    const { refreshUnlessOutdated } = await fresh("A");
    g.fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    const refresh = vi.fn();
    expect(await refreshUnlessOutdated(refresh)).toBe("refreshed"); expect(refresh).toHaveBeenCalledTimes(1);
    g.fetch = vi.fn(async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    expect(await refreshUnlessOutdated(refresh)).toBe("refreshed");
  });
  it("no build id of its own: refreshes at once, without asking", async () => {
    const { refreshUnlessOutdated } = await fresh("");
    const refresh = vi.fn(); void refreshUnlessOutdated(refresh);
    expect(refresh).toHaveBeenCalledTimes(1); expect(g.fetch).not.toHaveBeenCalled();
  });
});
