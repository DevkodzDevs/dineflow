import { describe, expect, it } from "vitest";
import { levelOf } from "./sound";

describe("a clip is brought to one loudness, never over full (2026-12-25)", () => {
  it("a quiet clip up, a loud one down, silence left alone", () => {
    const peak = (p: number) => Array.from({ length: 300 }, (_, i) => Math.sin(i) * p);
    for (const p of [0.45, 0.67, 0.89, 1]) { const x = peak(p), g = levelOf(x); expect(p * g).toBeLessThanOrEqual(0.94); expect(p * g).toBeGreaterThan(0.88); }
    expect(levelOf(peak(0.1))).toBe(2.2); expect(levelOf(new Array(300).fill(0))).toBe(1);
  });
});
