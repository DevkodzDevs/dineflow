import { describe, expect, it } from "vitest";
import { tamilWhen } from "./tamil";

describe("Madz says dates in Tamil words, India time (2026-12-24)", () => {
  it("names the month and the part of the day in Tamil, with no English", () => {
    expect(tamilWhen("2026-12-19T13:19:00Z")).toBe("டிசம்பர் 19, மாலை 6:49");       // 18:49 IST
    expect(tamilWhen("2026-12-19T03:05:00Z")).toBe("டிசம்பர் 19, காலை 8:35");
    expect(tamilWhen("2026-12-19T16:00:00Z")).toBe("டிசம்பர் 19, இரவு 9:30");
    expect(tamilWhen("2026-12-24T12:00:00+05:30", false)).toBe("டிசம்பர் 24");
    expect(tamilWhen("2026-12-19T13:19:00Z")).not.toMatch(/[a-z]/i);
  });
});
