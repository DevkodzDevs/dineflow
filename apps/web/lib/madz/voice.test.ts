import { describe, expect, it, vi } from "vitest";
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

describe("a \"no\" from the server holds a minute, not the whole visit (2026-12-25: key and plan put right, the open page kept the robot voice)", () => {
  it("asks again after a minute, and keeps a yes", async () => {
    vi.resetModules();
    let t = 1000, voice = false, asks = 0;
    vi.spyOn(performance, "now").mockImplementation(() => t);
    vi.stubGlobal("fetch", vi.fn(async () => { asks++; return new Response(JSON.stringify({ voice }), { status: 200 }); }));
    const { cloudReady, AGAIN_MS } = await import("./voice");
    expect(await cloudReady()).toBe(false); expect(asks).toBe(1);
    t += 10_000; expect(await cloudReady()).toBe(false); expect(asks).toBe(1);          // within the minute: not asked again
    voice = true; t += AGAIN_MS; expect(await cloudReady()).toBe(true); expect(asks).toBe(2);
    t += 10 * AGAIN_MS; expect(await cloudReady()).toBe(true); expect(asks).toBe(2);     // a yes is kept
    vi.unstubAllGlobals(); vi.restoreAllMocks();
  });
});
