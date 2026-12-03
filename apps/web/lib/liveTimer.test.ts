import { describe, expect, it } from "vitest";
import { JOIN_GRACE_MS, SAFETY_MS, timerShouldRefresh } from "./liveTimer";

describe("useLive's timer (2026-12-03): a net while the socket is joined", () => {
  it("does not refresh on its tick while the socket is joined and a refresh was recent", () => {
    expect(timerShouldRefresh({ visible: true, joined: true, sinceLast: 15_000 })).toBe(false);
    expect(timerShouldRefresh({ visible: true, joined: true, sinceLast: SAFETY_MS - 1 })).toBe(false);
  });
  it("still refreshes once nothing has for SAFETY_MS (a hard delete, anything the socket missed)", () => {
    expect(timerShouldRefresh({ visible: true, joined: true, sinceLast: SAFETY_MS })).toBe(true);
  });
  it("refreshes on every tick while the socket is not joined (joining, dropped, refused) — as before", () => {
    expect(timerShouldRefresh({ visible: true, joined: false, sinceLast: 0 })).toBe(true);
  });
  it("never refreshes a hidden tab (the tab coming back does)", () => {
    expect(timerShouldRefresh({ visible: false, joined: false, sinceLast: SAFETY_MS * 10 })).toBe(false);
  });
  it("keeps the numbers sane: the net is minutes, the join grace a few seconds", () => {
    expect(SAFETY_MS).toBe(300_000);
    expect(JOIN_GRACE_MS).toBeLessThan(10_000);
  });
});
