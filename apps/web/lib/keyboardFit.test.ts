import { describe, expect, it } from "vitest";
import { frameBox, isTypingTarget, keyboardOpen, overlap, scrollDelta } from "./keyboardFit";

describe("keyboardOpen", () => {
  it("is open when the visible part is much shorter than the layout viewport", () => {
    expect(keyboardOpen(834, 540)).toBe(true);     // an iPad with the software keyboard up
    expect(keyboardOpen(1194, 560)).toBe(true);
  });
  it("is not open for a collapsing address bar or the shortcuts strip", () => {
    expect(keyboardOpen(834, 834)).toBe(false);
    expect(keyboardOpen(834, 780)).toBe(false);
    expect(keyboardOpen(834, 715)).toBe(false);    // 119px, just under
    expect(keyboardOpen(834, 714)).toBe(true);     // 120px
  });
  it("is not open while pinch-zoomed (zoom also shrinks the visual viewport)", () => {
    expect(keyboardOpen(834, 417, 2)).toBe(false);
    expect(keyboardOpen(834, 540, 1)).toBe(true);
  });
  it("is closed on nonsense numbers", () => {
    expect(keyboardOpen(0, 0)).toBe(false);
    expect(keyboardOpen(NaN, 300)).toBe(false);
    expect(keyboardOpen(800, 0)).toBe(false);
  });
});

describe("frameBox", () => {
  it("follows the visual viewport", () => {
    expect(frameBox(540.4, 0)).toEqual({ top: 0, height: 540 });
    expect(frameBox(540, 123.6)).toEqual({ top: 124, height: 540 });
  });
  it("never goes negative (iOS rubber-band reports a negative offset)", () => {
    expect(frameBox(540, -20)).toEqual({ top: 0, height: 540 });
    expect(frameBox(-5, 0).height).toBe(0);
  });
});

describe("scrollDelta", () => {
  const view = { top: 100, bottom: 600 };           // 500 tall, centre 350
  it("leaves a field that is already comfortably visible", () => {
    expect(scrollDelta({ top: 300, bottom: 344 }, view)).toBe(0);
    expect(scrollDelta({ top: 116, bottom: 160 }, view)).toBe(0);   // exactly the pad from the top
    expect(scrollDelta({ top: 540, bottom: 584 }, view)).toBe(0);   // exactly the pad from the bottom
  });
  it("brings a field hidden below the view to the middle", () => {
    // a 44px field whose centre is at 800 → needs to move up 450
    expect(scrollDelta({ top: 778, bottom: 822 }, view)).toBe(450);
  });
  it("brings a field above the view down to the middle", () => {
    expect(scrollDelta({ top: -50, bottom: -6 }, view)).toBe(-378);   // centre -28 → 350
  });
  it("moves a field that is only half hidden", () => {
    expect(scrollDelta({ top: 570, bottom: 614 }, view)).toBe(242);   // centre 592 → 350
  });
  it("lines a field taller than the view up with its top", () => {
    expect(scrollDelta({ top: 400, bottom: 1200 }, view)).toBe(284);  // 400 - 100 - 16
  });
  it("does nothing when there is no room", () => {
    expect(scrollDelta({ top: 0, bottom: 40 }, { top: 100, bottom: 100 })).toBe(0);
  });
});

describe("overlap", () => {
  it("clips a scroller to the visible screen", () => {
    expect(overlap({ top: 0, bottom: 1000 }, { top: 0, bottom: 540 })).toEqual({ top: 0, bottom: 540 });
    expect(overlap({ top: 200, bottom: 400 }, { top: 0, bottom: 540 })).toEqual({ top: 200, bottom: 400 });
  });
  it("collapses when they do not meet", () => {
    const o = overlap({ top: 700, bottom: 900 }, { top: 0, bottom: 540 });
    expect(o.bottom - o.top).toBe(0);
  });
});

describe("isTypingTarget", () => {
  it("is true for text-like fields", () => {
    expect(isTypingTarget({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", type: "tel" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", type: "number" })).toBe(true);
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingTarget({ tagName: "SELECT" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
  it("is false for things that raise no keyboard", () => {
    expect(isTypingTarget({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isTypingTarget({ tagName: "INPUT", type: "radio" })).toBe(false);
    expect(isTypingTarget({ tagName: "INPUT", type: "range" })).toBe(false);
    expect(isTypingTarget({ tagName: "INPUT", type: "submit" })).toBe(false);
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget({ tagName: "DIV" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
