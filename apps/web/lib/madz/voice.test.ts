import { describe, expect, it } from "vitest";
import { saidAt, voiceScore } from "./voice";

describe("Madz's voice picks a natural voice and says words, not symbols (2026-12-23)", () => {
  it("prefers natural India voices of the asked language", () => {
    const ta = voiceScore({ name: "Microsoft Pallavi Online (Natural) - Tamil (India)", lang: "ta-IN", localService: false }, "ta");
    const enIn = voiceScore({ name: "Google English (India)", lang: "en-IN" }, "en");
    const enUs = voiceScore({ name: "Microsoft David", lang: "en-US", localService: true }, "en");
    expect(ta).toBeGreaterThan(0);
    expect(enIn).toBeGreaterThan(enUs);
    expect(voiceScore({ name: "Microsoft David", lang: "en-US" }, "ta")).toBe(-1);   // English voice is not a Tamil voice
    expect(voiceScore({ name: "x", lang: "ta_IN" }, "ta")).toBeGreaterThanOrEqual(0);
    expect(voiceScore({ name: "Microsoft Pallavi Online (Natural) - Tamil (India)", lang: "ta-IN" }, "mix")).toBeGreaterThan(0);   // Mix is said in Tamil
    expect(voiceScore({ name: "Google English (India)", lang: "en-IN" }, "mix")).toBe(-1);
  });
  it("knows how far the real voice has got from its letter times", () => {
    const ends = [0.1, 0.2, 0.3, 0.4];
    expect(saidAt(ends, 0)).toBe(0); expect(saidAt(ends, 0.15)).toBe(0.5); expect(saidAt(ends, 9)).toBe(1); expect(saidAt([], 1)).toBe(0);
  });
});
