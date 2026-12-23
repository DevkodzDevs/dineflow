import { describe, expect, it } from "vitest";
import { spoken, voiceScore } from "./voice";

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
  it("reads # and dashes like a person", () => {
    expect(spoken("Bill #23 — paid", "en")).toBe("Bill number 23, paid");
    expect(spoken("பில் #23 paid", "ta")).toBe("பில் நம்பர் 23 paid");
    expect(spoken("“T2” is ready", "en")).toBe("T2 is ready");
  });
});
