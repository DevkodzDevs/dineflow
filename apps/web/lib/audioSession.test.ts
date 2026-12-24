import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* 2026-12-25, the owner: a locked iPhone showed "Control room · DineFlow" as a player. Off the lock screen when nobody needs sound. */
describe("the phone's sound is asked for, and given back", () => {
  let session: { type: string }, media: { metadata: unknown; playbackState: string }, listeners: Record<string, () => void>, doc: { visibilityState: string };
  beforeEach(() => {
    vi.resetModules(); vi.useFakeTimers();
    session = { type: "auto" }; media = { metadata: { title: "x" }, playbackState: "playing" }; listeners = {}; doc = { visibilityState: "visible" };
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("navigator", { audioSession: session, mediaSession: media });
    vi.stubGlobal("document", Object.assign(doc, { addEventListener: (e: string, f: () => void) => { listeners[e] = f; } }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("picks the session the owners need together", async () => {
    const { sessionFor } = await import("./audioSession");
    expect(sessionFor([])).toBe("auto");
    expect(sessionFor(["playback"])).toBe("playback");
    expect(sessionFor(["playback", "play-and-record"])).toBe("play-and-record");
  });

  it("a tone asks for playback; after it the session is auto, the lock screen is cleared and the players sleep", async () => {
    const { want, onQuiet } = await import("./audioSession");
    const slept = vi.fn(); onQuiet(slept);
    want("tone", "playback"); expect(session.type).toBe("playback");
    want("tone", null); expect(session.type).toBe("auto");
    expect(slept).not.toHaveBeenCalled();            // a breath first: two tones in a row do not flap
    vi.advanceTimersByTime(1600);
    expect(slept).toHaveBeenCalledTimes(1);
    expect(media.metadata).toBeNull(); expect(media.playbackState).toBe("none");
  });

  it("the Staff corner's music stays: its controls are wanted on the lock screen", async () => {
    const { want, onQuiet } = await import("./audioSession");
    const slept = vi.fn(); onQuiet(slept);
    want("music", "playback"); want("tone", "playback"); want("tone", null);
    vi.advanceTimersByTime(5000);
    expect(session.type).toBe("playback"); expect(slept).not.toHaveBeenCalled(); expect(media.playbackState).toBe("playing");
  });

  it("listening wins over speaking; a hidden page lets go of everything but the music", async () => {
    const { want, owners } = await import("./audioSession");
    want("madz-voice", "playback"); want("madz-ears", "play-and-record");
    expect(session.type).toBe("play-and-record");
    doc.visibilityState = "hidden"; listeners.visibilitychange();
    expect(owners()).toEqual([]); expect(session.type).toBe("auto"); expect(media.metadata).toBeNull();
  });
});
