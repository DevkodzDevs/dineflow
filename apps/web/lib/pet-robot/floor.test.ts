import { describe, expect, it } from "vitest";
import { floorOf } from "./floor";

const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });
describe("the robot's floor (2026-12-25, the owner: it was hidden behind the Send to kitchen bar)", () => {
  const W = 390, H = 664, tab = box(12, 588, 366, 64), cart = box(16, 506, 358, 72);
  it("the foot of the screen, or the top of the tab bar", () => {
    expect(floorOf(1440, 900, null, [], [])).toEqual({ pad: 0, left: 0, right: 0, bar: false });
    expect(floorOf(W, H, tab, [], []).pad).toBe(82);
    expect(floorOf(1440, 900, box(0, 0, 0, 0), [box(0, 0, 0, 0)], []).pad).toBe(0);   // hidden at this width
  });
  it("on the bar, between its ends", () => {
    expect(floorOf(W, H, tab, [cart], [])).toEqual({ pad: 158, left: 16, right: 16, bar: true });
    expect(floorOf(834, 1194, null, [box(16, 1106, 802, 72)], [])).toMatchObject({ pad: 88, bar: true });   // a tablet has no tab bar
    expect(floorOf(W, H, tab, [box(16, 578, 358, 0)], []).bar).toBe(false);   // an empty ticket: the bar has no height
  });
  it("not on a bar in the middle of the page, a small one or a sheet", () => {
    for (const b of [box(16, 300, 358, 60), box(100, 506, 120, 60), box(0, 100, 390, 564)]) expect(floorOf(W, H, tab, [b], []).bar).toBe(false);
  });
  it("keeps out from behind the round button in the corner", () => {
    expect(floorOf(W, H, tab, [], [box(318, 520, 56, 56)]).right).toBe(76);
    expect(floorOf(W, H, tab, [cart], [box(318, 440, 56, 56)]).right).toBe(76);
    expect(floorOf(W, H, tab, [], [box(318, 200, 56, 56)]).right).toBe(0);
  });
});
