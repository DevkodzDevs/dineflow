import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* the recorder (Chrome on iPad) with a fake microphone, player and recorder: does it keep the microphone between sentences? */
const ctx = {
  state: "running", resume: async () => {},
  createMediaStreamSource: () => ({ connect: () => {}, disconnect: () => {} }),
  createAnalyser: () => ({ fftSize: 1024, getFloatTimeDomainData: (b: Float32Array) => b.fill(0) }),
};
vi.mock("./sound", () => ({ audio: () => ctx, route: () => {} }));
import { micLive, openEars } from "./ears";

class FakeTrack { enabled = true; readyState = "live"; stopped = false; stop() { this.stopped = true; this.readyState = "ended"; } }
class FakeStream { tracks = [new FakeTrack()]; getTracks() { return this.tracks; } getAudioTracks() { return this.tracks; } }
class FakeRecorder {
  static isTypeSupported = () => true;
  state = "inactive"; mimeType = "audio/mp4"; ondataavailable: unknown = null; onstop: (() => void) | null = null;
  start() { this.state = "recording"; } stop() { this.state = "inactive"; this.onstop?.(); }
}

describe("the microphone stays on from the double tap to the end (2026-12-25, the owner: \"microphone allowed\" on and off)", () => {
  let asked = 0, streams: FakeStream[] = [];
  beforeEach(() => {
    vi.useFakeTimers(); asked = 0; streams = [];
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1",
      mediaDevices: { getUserMedia: async () => { asked++; const s = new FakeStream(); streams.push(s); return s; } },
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const make = () => openEars({ onVoice: () => {}, onWords: () => {}, onSaid: () => {}, onDeaf: () => {} }, { lang: () => "en", cloud: async () => true });

  it("asks for the microphone once, mutes it while Madz answers, and lets it go only when closed", async () => {
    const ears = make();
    ears.resume(); await vi.advanceTimersByTimeAsync(200);
    expect(asked).toBe(1);
    const track = streams[0].tracks[0];
    expect(track.enabled).toBe(true);

    ears.pause();                                   // Madz thinks and speaks: it must not hear itself
    expect(track.enabled).toBe(false); expect(track.stopped).toBe(false);

    ears.resume(); await vi.advanceTimersByTimeAsync(200);
    ears.pause(); ears.resume(); await vi.advanceTimersByTimeAsync(200);
    expect(asked).toBe(1);                          // three sentences, one ask
    expect(track.enabled).toBe(true);

    ears.close();
    expect(track.stopped).toBe(true);               // double tap off: the microphone is let go
  });

  it("an iPhone that crackles: the microphone is let go while Madz speaks, kept when the voice is off", async () => {
    vi.stubGlobal("navigator", { ...navigator, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0 Mobile/15E148 Safari/604.1", mediaDevices: navigator.mediaDevices });
    let aloud = true;
    const ears = openEars({ onVoice: () => {}, onWords: () => {}, onSaid: () => {}, onDeaf: () => {} }, { lang: () => "en", cloud: async () => true, aloud: () => aloud });
    ears.resume(); await vi.advanceTimersByTimeAsync(200); expect(asked).toBe(1);
    ears.pause(); expect(streams[0].tracks[0].stopped).toBe(true);
    ears.resume(); await vi.advanceTimersByTimeAsync(200); expect(asked).toBe(2);
    aloud = false; ears.pause(); expect(streams[1].tracks[0].stopped).toBe(false);
    ears.close(); expect(streams[1].tracks[0].stopped).toBe(true);
  });

  it("asks again only when the device took the microphone away (a phone call)", async () => {
    const ears = make();
    ears.resume(); await vi.advanceTimersByTimeAsync(200); ears.pause();
    streams[0].tracks[0].readyState = "ended";
    ears.resume(); await vi.advanceTimersByTimeAsync(200);
    expect(asked).toBe(2);
    ears.close(); expect(streams[1].tracks[0].stopped).toBe(true);
  });

  it("knows a microphone that can still be used", () => {
    expect(micLive({ getAudioTracks: () => [{ readyState: "live" }] })).toBe(true);
    expect(micLive({ getAudioTracks: () => [{ readyState: "ended" }] })).toBe(false);
    expect(micLive({ getAudioTracks: () => [] })).toBe(false);
  });
});
