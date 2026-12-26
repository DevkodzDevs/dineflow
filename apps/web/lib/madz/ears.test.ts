import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { borrowedSafari, crackles, makeVad, openEars } from "./ears";

describe("which browsers only pretend to listen (2026-12-24, the owner's iPhone)", () => {
  const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  it("Chrome, Firefox and Edge on an iPhone do; Safari, Android and computers do not", () => {
    expect(borrowedSafari(`${IOS} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`)).toBe(true);
    expect(borrowedSafari(`${IOS} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`)).toBe(true);
    expect(borrowedSafari(`${IOS} EdgiOS/143.0 Version/19.0 Mobile/15E148 Safari/604.1`)).toBe(true);
    expect(borrowedSafari(`${IOS} Version/19.2 Mobile/15E148 Safari/604.1`)).toBe(false);
    expect(borrowedSafari("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36")).toBe(false);
    expect(borrowedSafari("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36")).toBe(false);
  });
});

describe("the iPhones that crackle while the microphone is open (WebKit 326286: iOS 26.2 to 27.1)", () => {
  const cr = (v: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.8154.57 Mobile/15E148 Safari/604.1`;
  it("knows them by version; an iPad that hides its version counts as one", () => {
    for (const v of ["26_2", "26_2_1", "26_7", "27_0_0", "27_1"]) expect(crackles(cr(v)), v).toBe(true);
    for (const v of ["18_7", "26_1", "26_0_1", "27_2", "27_2_1", "28_0"]) expect(crackles(cr(v)), v).toBe(false);
    expect(crackles("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159 Version/26.0 Safari/605.1.15")).toBe(true);
    expect(crackles("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36")).toBe(false);
  });
});

describe("hearing a voice above the room", () => {
  const play = (vad: ReturnType<typeof makeVad>, from: number, ms: number, level: number) => {
    const out: { what: string; t: number }[] = [];
    for (let t = from; t < from + ms; t += 50) { const w = vad(level, t); if (w) out.push({ what: w, t }); }
    return out;
  };
  it("starts on a voice and ends half a second after it stops", () => {
    const vad = makeVad();
    expect(play(vad, 0, 2000, 0.006)).toEqual([]);
    const start = play(vad, 2000, 1500, 0.09); expect(start.map((x) => x.what)).toEqual(["start"]); expect(start[0].t).toBeLessThanOrEqual(2150);
    const end = play(vad, 3500, 2000, 0.006); expect(end.map((x) => x.what)).toEqual(["end"]); expect(end[0].t).toBeGreaterThanOrEqual(4000); expect(end[0].t).toBeLessThanOrEqual(4100);
  });
  it("a breath inside a sentence does not end it", () => {
    const vad = makeVad(); play(vad, 0, 1000, 0.006); play(vad, 1000, 1000, 0.09);
    expect(play(vad, 2000, 400, 0.006)).toEqual([]); expect(play(vad, 2400, 800, 0.09)).toEqual([]);
  });
  it("a click is not a voice, and a loud kitchen is only the room", () => {
    const vad = makeVad(); play(vad, 0, 1000, 0.006);
    expect(play(vad, 1000, 100, 0.2)).toEqual([]);
    const loud = makeVad(); for (let t = 0, l = 0.006; t < 20000; t += 50, l = Math.min(0.05, l + 0.0004)) loud(l, t);
    expect(play(loud, 20000, 3000, 0.055)).toEqual([]);                       // the hum goes on: nothing
    expect(play(loud, 23000, 500, 0.3).map((x) => x.what)).toEqual(["start"]);   // a voice over it
  });
  it("never records for more than 12 seconds", () => {
    const vad = makeVad(); play(vad, 0, 1000, 0.006);
    expect(play(vad, 1000, 13000, 0.2).map((x) => x.what)[1]).toBe("end");
  });
});

/* a browser's recognition, played by hand */
class FakeRec {
  static made: FakeRec[] = [];
  lang = ""; interimResults = false; continuous = false; aborted = false;
  onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: { error?: string }) => void) | null = null;
  constructor() { FakeRec.made.push(this); }
  start() { /* listening */ }
  abort() { this.aborted = true; this.onend?.(); }
  hear(...r: [string, boolean][]) { this.onresult?.({ results: r.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })) }); }
}
const now = () => FakeRec.made[FakeRec.made.length - 1];

describe("the ears stay open between two double taps", () => {
  beforeEach(() => {
    vi.useFakeTimers(); FakeRec.made = [];
    vi.stubGlobal("window", Object.assign(globalThis, { SpeechRecognition: FakeRec }));
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36" });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete (globalThis as { SpeechRecognition?: unknown }).SpeechRecognition; });
  const make = (cloud = false) => {
    const said: string[] = [], deaf: string[] = []; let voices = 0;
    const ears = openEars({ onVoice: () => { voices++; }, onWords: () => {}, onSaid: (t) => { said.push(t); }, onDeaf: (w) => { deaf.push(w); } }, { lang: () => "en", cloud: async () => cloud });
    return { ears, said, deaf, voices: () => voices };
  };

  it("hands over one sentence at a time and goes on listening", () => {
    const x = make(); x.ears.resume();
    now().hear(["is room", false]); expect(x.voices()).toBe(1);
    now().hear(["is room 102 clean", true]); vi.advanceTimersByTime(400);
    expect(x.said).toEqual(["is room 102 clean"]);
    now().hear(["is room 102 clean", true], [" is bill 23 paid", true]); vi.advanceTimersByTime(400);
    expect(x.said).toEqual(["is room 102 clean", "is bill 23 paid"]);
    expect(x.voices()).toBe(2);
  });
  it("a sentence the browser never marks as finished is handed over after a pause (iPhone Safari)", () => {
    const x = make(); x.ears.resume(); now().hear(["open the kitchen", false]);
    vi.advanceTimersByTime(1000); expect(x.said).toEqual([]);
    vi.advanceTimersByTime(600); expect(x.said).toEqual(["open the kitchen"]);
  });
  it("starts again each time the browser gives up on a silence", () => {
    const x = make(); x.ears.resume(); const first = now();
    vi.advanceTimersByTime(8000); first.onend?.(); vi.advanceTimersByTime(200);
    expect(FakeRec.made.length).toBe(2); now().hear(["help", true]); vi.advanceTimersByTime(400); expect(x.said).toEqual(["help"]);
  });
  it("paused: hears nothing; resumed: hears again; closed: for good", () => {
    const x = make(); x.ears.resume(); const a = now(); x.ears.pause(); expect(a.aborted).toBe(true);
    a.hear(["my own voice", true]); vi.advanceTimersByTime(2000); expect(x.said).toEqual([]); expect(FakeRec.made.length).toBe(1);
    x.ears.resume(); expect(FakeRec.made.length).toBe(2); x.ears.close(); x.ears.resume(); expect(FakeRec.made.length).toBe(2);
  });
  it("says why when it cannot listen: refused by the person, or not possible in this browser", async () => {
    const x = make(); x.ears.resume(); now().onerror?.({ error: "not-allowed" }); await vi.advanceTimersByTimeAsync(1500); expect(x.deaf).toEqual(["denied"]);
    const y = make(); y.ears.resume(); now().onerror?.({ error: "service-not-allowed" }); await vi.advanceTimersByTimeAsync(1500); expect(y.deaf).toEqual(["browser"]);
  });
});

describe("the server's ears refusing (2026-12-25, the owner's iPad: every sentence refused, Madz silent all night)", () => {
  it("off at once on 503 or 403; off after two other refusals in a row; a slow-down or a lost line is waited out", async () => {
    const { heardBack } = await import("./ears");
    expect(heardBack(503, 0)).toEqual({ gone: true, fails: 0 });
    expect(heardBack(403, 0)).toEqual({ gone: true, fails: 0 });
    expect(heardBack(502, 0)).toEqual({ gone: false, fails: 1 });
    expect(heardBack(502, 1)).toEqual({ gone: true, fails: 2 });
    expect(heardBack(200, 1)).toEqual({ gone: false, fails: 0 });
    expect(heardBack(429, 1)).toEqual({ gone: false, fails: 1 });
    expect(heardBack(0, 1)).toEqual({ gone: false, fails: 1 });
  });
});
