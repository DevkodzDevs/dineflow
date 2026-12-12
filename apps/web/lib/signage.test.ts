import { describe, it, expect } from "vitest";
import { nextIndex, holdMs, loopSeconds, downloadOrder, staleKept, turnFor, screenStatus, fitWithin, fmtSize, fmtLength, mediaUrl, kindOf, safeFileName, weekMinuteIST, slotSpans, overlapOf, loopAt, toHM, fromHM, fmtClock, daysLabel, slotLabel, WEEK_MIN, EVERY_DAY, WEEKDAYS, WEEKEND, type SignMedia,
  canonicalMime, songTitle, hashSeed, mulberry32, shuffleOrder, musicOrder, nextTrack, prevTrack, freshCmd, volumeToGain, fadeGain, progressAt, musicSeconds,
  SIGN_MIMES, SIGN_ACCEPT, SIGN_POLL_FAST_MS, CMD_FRESH_MS, TOPIC_RE, type NowPlaying, type RemoteCmd } from "./signage";

const media = (id: string, kind: "image" | "video", duration_ms: number | null = null): SignMedia =>
  ({ id, kind, name: id, path: `r/${id}`, bytes: 1, mime: kind === "image" ? "image/jpeg" : "video/mp4", width: null, height: null, duration_ms, created_at: "" });

describe("Signage (0218)", () => {
  it("a loop goes round; Play once stops after the last; an empty loop has nothing next", () => {
    expect(nextIndex(0, 3, true)).toBe(1);
    expect(nextIndex(2, 3, true)).toBe(0);
    expect(nextIndex(2, 3, false)).toBe(-1);
    expect(nextIndex(0, 1, true)).toBe(0);
    expect(nextIndex(0, 0, true)).toBe(-1);
  });

  it("a picture stays its seconds; a video runs to its length plus a margin, ten minutes when unknown", () => {
    expect(holdMs({ kind: "image", seconds: 8, duration_ms: null })).toBe(8000);
    expect(holdMs({ kind: "image", seconds: 0, duration_ms: null })).toBe(2000);
    expect(holdMs({ kind: "video", seconds: 8, duration_ms: 15000 })).toBe(23000);
    expect(holdMs({ kind: "video", seconds: 8, duration_ms: null })).toBe(600000);
  });

  it("a loop's length counts pictures by their seconds and videos by their length", () => {
    const m = new Map([["a", media("a", "image")], ["v", media("v", "video", 30500)]]);
    expect(loopSeconds([{ media_id: "a", seconds: null }, { media_id: "v", seconds: null }, { media_id: "a", seconds: 5 }, { media_id: "gone", seconds: 9 }], m, 10)).toBe(10 + 31 + 5);
  });

  it("files download from the step about to play, round, each once", () => {
    const items = [{ path: "a" }, { path: "b" }, { path: "a" }, { path: "c" }];
    expect(downloadOrder(items, 1).map((i) => i.path)).toEqual(["b", "a", "c"]);
    expect(downloadOrder(items, 0).map((i) => i.path)).toEqual(["a", "b", "c"]);
    expect(downloadOrder([], 0)).toEqual([]);
  });

  it("files the TV no longer plays are let go", () => {
    expect(staleKept(["u1", "u2", "u3"], ["u2", "u4"])).toEqual(["u1", "u3"]);
  });

  it("a TV on its side is drawn turned", () => {
    expect(turnFor("landscape")).toBe(0);
    expect(turnFor("portrait_left")).toBe(-90);
    expect(turnFor("portrait_right")).toBe(90);
  });

  it("a TV is online while it asked in the last two and a half minutes", () => {
    const now = Date.parse("2026-12-08T10:00:00Z");
    expect(screenStatus(null, now)).toBe("never");
    expect(screenStatus("2026-12-08T09:58:00Z", now)).toBe("online");
    expect(screenStatus("2026-12-08T09:55:00Z", now)).toBe("offline");
  });

  it("a big picture shrinks to 1920 on its longer side; a small one is left alone", () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 1920, h: 1440, scaled: true });
    expect(fitWithin(1080, 1920)).toEqual({ w: 1080, h: 1920, scaled: false });
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600, scaled: false });
  });

  it("sizes and lengths read plainly", () => {
    expect(fmtSize(0)).toBe("0 KB");
    expect(fmtSize(840 * 1024)).toBe("840 KB");
    expect(fmtSize(3.4 * 1048576)).toBe("3.4 MB");
    expect(fmtSize(250 * 1048576)).toBe("250 MB");
    expect(fmtLength(15)).toBe("0:15");
    expect(fmtLength(125)).toBe("2:05");
    expect(fmtLength(3723)).toBe("1:02:03");
  });

  it("a file's address is the public bucket's, each part encoded", () => {
    expect(mediaUrl("https://x.supabase.co/", "rid/ab-my ad.mp4")).toBe("https://x.supabase.co/storage/v1/object/public/signage/rid/ab-my%20ad.mp4");
  });

  it("only what a TV can show is taken; names are made safe", () => {
    expect(kindOf("image/webp")).toBe("image");
    expect(kindOf("video/mp4")).toBe("video");
    expect(kindOf("video/quicktime")).toBeNull();
    expect(kindOf("application/pdf")).toBeNull();
    expect(safeFileName("Diwali Offer (final).JPG")).toBe("Diwali-Offer-final-.JPG");
    expect(safeFileName("..")).toBe("file");
  });
});

describe("Signage schedules (0219)", () => {
  // Monday 7 December 2026; India is UTC+5:30, so 07:30 IST is 02:00 UTC
  const ist = (day: number, h: number, m = 0) => Date.UTC(2026, 11, 7 + day, h, m) - 330 * 60000;

  it("reads the minute of the week in India time, whatever the device's zone", () => {
    expect(weekMinuteIST(ist(0, 7, 30))).toBe(450);
    expect(weekMinuteIST(ist(6, 23, 59))).toBe(WEEK_MIN - 1);
    expect(weekMinuteIST(ist(7, 0, 0))).toBe(0);                    // the next Monday
    expect(weekMinuteIST(Date.UTC(2026, 11, 7, 20, 0))).toBe(1 * 1440 + 90);   // 20:00 UTC Monday is 01:30 Tuesday in India
  });

  it("splits a time into its days; past midnight runs into the next day and round the week", () => {
    expect(slotSpans({ days: 1, start: 420, end: 660 })).toEqual([[420, 660]]);
    expect(slotSpans({ days: 3, start: 1380, end: 120 })).toEqual([[1380, 1560], [2820, 3000]]);
    expect(slotSpans({ days: 64, start: 1380, end: 60 })).toEqual([[6 * 1440 + 1380, WEEK_MIN], [0, 60]]);
    expect(slotSpans({ days: 1, start: 600, end: 600 })).toEqual([]);
  });

  it("finds overlaps the way the database refuses them", () => {
    expect(overlapOf([{ days: 1, start: 420, end: 660 }, { days: 1, start: 660, end: 840 }])).toBeNull();     // back to back
    expect(overlapOf([{ days: 1, start: 420, end: 660 }, { days: 2, start: 420, end: 660 }])).toBeNull();     // other days
    expect(overlapOf([{ days: 1, start: 600, end: 720 }, { days: 3, start: 700, end: 800 }])).toEqual([1, 2]);
    expect(overlapOf([{ days: 2, start: 60, end: 180 }, { days: 1, start: 1380, end: 120 }])).toEqual([1, 2]);
    expect(overlapOf([{ days: 1, start: 30, end: 120 }, { days: 64, start: 1380, end: 60 }])).toEqual([1, 2]);
    expect(overlapOf([{ days: 1, start: 0, end: 60 }, { days: 1, start: 100, end: 200 }, { days: 1, start: 150, end: 160 }])).toEqual([2, 3]);
  });

  it("plays a time's loop inside it and the TV's own outside", () => {
    const item = (id: string) => ({ id, kind: "image" as const, path: `r/${id}`, mime: "image/jpeg", bytes: 1, seconds: 5, duration_ms: null });
    const pl = (id: string) => ({ id, name: id, loop: true, transition: "fade" as const, fit: "cover" as const, seconds: 5 });
    const feed = {
      playlist: pl("main"), items: [item("m")],
      slots: [{ days: WEEKDAYS, start: 420, end: 660, playlist_id: "brk" }, { days: WEEKEND, start: 1380, end: 120, playlist_id: "bar" },
              { days: EVERY_DAY, start: 720, end: 780, playlist_id: "main" }, { days: 1, start: 900, end: 960, playlist_id: "gone" }],
      loops: [{ playlist: pl("brk"), items: [item("b")] }, { playlist: pl("bar"), items: [item("x")] }],
    };
    expect(loopAt(feed, ist(0, 6, 59)).playlist?.id).toBe("main");
    expect(loopAt(feed, ist(0, 7, 0)).playlist?.id).toBe("brk");
    expect(loopAt(feed, ist(4, 10, 59)).items[0].id).toBe("b");
    expect(loopAt(feed, ist(0, 11, 0)).playlist?.id).toBe("main");      // to is not included
    expect(loopAt(feed, ist(5, 7, 30)).playlist?.id).toBe("main");      // Saturday: no breakfast time
    expect(loopAt(feed, ist(6, 1, 30)).playlist?.id).toBe("bar");       // Saturday 23:00 – Sunday 02:00
    expect(loopAt(feed, ist(7, 1, 30)).playlist?.id).toBe("bar");       // Sunday 23:00 – Monday 02:00, round the week
    expect(loopAt(feed, ist(2, 12, 15)).slot?.playlist_id).toBe("main"); // a time playing the TV's own loop
    expect(loopAt(feed, ist(0, 15, 30)).playlist?.id).toBe("main");     // its loop did not come with the feed: own loop
    expect(loopAt({ playlist: null, items: [] }, ist(0, 9)).playlist).toBeNull();   // a feed from before 0219
  });

  it("reads and writes times as people say them", () => {
    expect(toHM(450)).toBe("07:30"); expect(toHM(0)).toBe("00:00");
    expect(fromHM("19:05")).toBe(1145); expect(fromHM("7:30")).toBe(450); expect(fromHM("24:00")).toBeNull(); expect(fromHM("")).toBeNull();
    expect(fmtClock(0)).toBe("12:00 am"); expect(fmtClock(450)).toBe("7:30 am"); expect(fmtClock(720)).toBe("12:00 pm"); expect(fmtClock(1380)).toBe("11:00 pm");
    expect(daysLabel(EVERY_DAY)).toBe("Every day"); expect(daysLabel(WEEKDAYS)).toBe("Mon–Fri"); expect(daysLabel(WEEKEND)).toBe("Sat, Sun");
    expect(daysLabel(1 | 4 | 16)).toBe("Mon, Wed, Fri"); expect(daysLabel(2 | 4 | 8 | 32)).toBe("Tue–Thu, Sat");
    expect(slotLabel({ days: WEEKEND, start: 1380, end: 120 })).toBe("Sat, Sun · 11:00 pm – 2:00 am next day");
  });
});

describe("Signage music (0229)", () => {
  it("songs are a kind the bucket and the file picker take", () => {
    for (const m of ["audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/webm"]) { expect(SIGN_MIMES).toContain(m); expect(kindOf(m)).toBe("audio"); expect(SIGN_ACCEPT).toContain(m); }
    for (const e of [".mp3", ".m4a", ".aac", ".ogg", ".oga", ".wav"]) expect(SIGN_ACCEPT).toContain(e);
    expect(kindOf("audio/flac")).toBeNull();
    expect(kindOf("video/webm")).toBe("video");
  });

  it("the constants are what the plan says", () => {
    expect(SIGN_POLL_FAST_MS).toBe(10000);
    expect(CMD_FRESH_MS).toBe(60000);
    expect(TOPIC_RE.test(`sgn:${"a1".repeat(16)}`)).toBe(true);
    expect(TOPIC_RE.test(`sgn:${"a1".repeat(15)}`)).toBe(false);       // too short
    expect(TOPIC_RE.test(`sgn:${"A1".repeat(16)}`)).toBe(false);       // lower case only
    expect(TOPIC_RE.test(`room:${"a1".repeat(16)}`)).toBe(false);
  });

  it("a browser's other names for a type are mapped to the bucket's", () => {
    expect(canonicalMime("a.m4a", "audio/x-m4a")).toBe("audio/mp4");
    for (const t of ["audio/mp3", "audio/mpeg3", "audio/x-mpeg"]) expect(canonicalMime("a.mp3", t)).toBe("audio/mpeg");
    for (const t of ["audio/x-wav", "audio/wave", "audio/vnd.wave"]) expect(canonicalMime("a.wav", t)).toBe("audio/wav");
    for (const t of ["audio/vnd.dlna.adts", "audio/x-aac"]) expect(canonicalMime("a.aac", t)).toBe("audio/aac");
    expect(canonicalMime("a.opus", "audio/opus")).toBe("audio/ogg");
    expect(canonicalMime("a.mp3", "AUDIO/MPEG; charset=x")).toBe("audio/mpeg");
    expect(canonicalMime("a.png", "image/png")).toBe("image/png");
  });

  it("an empty or octet-stream type is decided by the extension; anything else is left as given", () => {
    expect(canonicalMime("Song One.MP3", "")).toBe("audio/mpeg");
    expect(canonicalMime("a.m4a", "application/octet-stream")).toBe("audio/mp4");
    expect(canonicalMime("a.aac", "")).toBe("audio/aac");
    expect(canonicalMime("a.ogg", "")).toBe("audio/ogg");
    expect(canonicalMime("a.oga", "")).toBe("audio/ogg");
    expect(canonicalMime("a.opus", "")).toBe("audio/ogg");
    expect(canonicalMime("a.wav", "")).toBe("audio/wav");
    expect(canonicalMime("clip.webm", "")).toBe("video/webm");          // a .webm with no type is a video
    expect(canonicalMime("p.jpeg", "")).toBe("image/jpeg");
    expect(canonicalMime("p.JPG", "")).toBe("image/jpeg");
    expect(canonicalMime("p.png", "")).toBe("image/png");
    expect(canonicalMime("p.webp", "")).toBe("image/webp");
    expect(canonicalMime("p.gif", "")).toBe("image/gif");
    expect(canonicalMime("v.mp4", "")).toBe("video/mp4");
    expect(canonicalMime("notes.pdf", "Application/PDF")).toBe("application/pdf");
    expect(canonicalMime("noext", "")).toBe("");                        // unknown: nothing invented
    expect(kindOf(canonicalMime("x.m4a", "audio/x-m4a"))).toBe("audio");
  });

  it("a song's title has no extension, track number or underscores, and is never empty", () => {
    expect(songTitle("01 - Tum Hi Ho.mp3")).toBe("Tum Hi Ho");
    expect(songTitle("01. Tum Hi Ho.m4a")).toBe("Tum Hi Ho");
    expect(songTitle("1_Tum_Hi_Ho.wav")).toBe("Tum Hi Ho");
    expect(songTitle("12) Kal Ho Naa Ho.ogg")).toBe("Kal Ho Naa Ho");
    expect(songTitle("Mr. Brightside.mp3")).toBe("Mr. Brightside");
    expect(songTitle("1999.mp3")).toBe("1999");                         // a title that is a number stays
    expect(songTitle("7 Rings.mp3")).toBe("7 Rings");                   // a number and a space is not a track number
    expect(songTitle("01.mp3")).toBe("01");
    expect(songTitle("  spaced   out  .mp3 ")).toBe("spaced out");
    for (const n of ["", "   ", ".mp3", "01 - .mp3", "___.mp3", "1_.wav"]) expect(songTitle(n).length).toBeGreaterThan(0);
    expect(songTitle("")).toBe("Song");
    expect(songTitle(".mp3")).toBe(".mp3");
  });

  it("a shuffle is a permutation, the same for the same seed, and puts the first song first", () => {
    const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
    for (const n of [0, 1, 2, 5, 40]) expect(sorted(shuffleOrder(n, 123))).toEqual(Array.from({ length: n }, (_, i) => i));
    expect(shuffleOrder(20, 7)).toEqual(shuffleOrder(20, 7));
    expect(shuffleOrder(20, 7)).not.toEqual(shuffleOrder(20, 8));
    expect(shuffleOrder(20, 7)).not.toEqual(Array.from({ length: 20 }, (_, i) => i));
    for (const first of [0, 3, 9]) { const o = shuffleOrder(10, 99, first); expect(o[0]).toBe(first); expect(sorted(o)).toEqual(sorted(Array.from({ length: 10 }, (_, i) => i))); }
    expect(shuffleOrder(10, 99, 3).slice(1)).toEqual(shuffleOrder(10, 99).filter((x) => x !== 3));   // the rest keep their shuffled order
    expect(sorted(shuffleOrder(5, 1, 17))).toEqual([0, 1, 2, 3, 4]);   // a first that is not there is ignored
    expect(shuffleOrder(5, 1, -1)).toEqual(shuffleOrder(5, 1));
  });

  it("the seed and the random run are stable", () => {
    expect(hashSeed("abc")).toBe(hashSeed("abc"));
    expect(hashSeed("abc")).not.toBe(hashSeed("abd"));
    expect(hashSeed("")).toBe(2166136261);
    expect(hashSeed("abc")).toBeGreaterThanOrEqual(0);
    expect(hashSeed("abc")).toBeLessThan(2 ** 32);
    const a = mulberry32(42), b = mulberry32(42);
    const run = Array.from({ length: 50 }, () => a());
    expect(run).toEqual(Array.from({ length: 50 }, () => b()));
    expect(run.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Set(run).size).toBeGreaterThan(45);
  });

  it("music plays as listed, or shuffled", () => {
    expect(musicOrder(4, false, 5)).toEqual([0, 1, 2, 3]);
    expect(musicOrder(4, false, 5, 2)).toEqual([0, 1, 2, 3]);           // not shuffled: first is not moved
    expect(musicOrder(0, false, 5)).toEqual([]);
    expect(musicOrder(6, true, 5, 4)).toEqual(shuffleOrder(6, 5, 4));
    expect(musicOrder(6, true, 5)[0]).toBe(shuffleOrder(6, 5)[0]);
  });

  it("the next song: natural end by repeat mode, the Remote's Next always moves on", () => {
    // natural end
    expect(nextTrack(0, 3, "all", false)).toBe(1);
    expect(nextTrack(2, 3, "all", false)).toBe(0);
    expect(nextTrack(1, 3, "one", false)).toBe(1);
    expect(nextTrack(2, 3, "one", false)).toBe(2);
    expect(nextTrack(0, 3, "off", false)).toBe(1);
    expect(nextTrack(2, 3, "off", false)).toBe(-1);
    expect(nextTrack(0, 1, "all", false)).toBe(0);
    expect(nextTrack(0, 1, "one", false)).toBe(0);
    expect(nextTrack(0, 1, "off", false)).toBe(-1);
    // the Remote's Next
    for (const r of ["all", "one", "off"] as const) {
      expect(nextTrack(0, 3, r, true)).toBe(1);
      expect(nextTrack(2, 3, r, true)).toBe(0);
      expect(nextTrack(0, 1, r, true)).toBe(0);
      expect(nextTrack(0, 0, r, true)).toBe(-1);
      expect(nextTrack(0, 0, r, false)).toBe(-1);
    }
  });

  it("Previous restarts a song more than three seconds in, else goes back and round", () => {
    expect(prevTrack(2, 3, 3001)).toBe(2);
    expect(prevTrack(2, 3, 3000)).toBe(1);                              // exactly three seconds is not "more than"
    expect(prevTrack(2, 3, 0)).toBe(1);
    expect(prevTrack(0, 3, 500)).toBe(2);                               // the first goes round to the last
    expect(prevTrack(0, 3, 9000)).toBe(0);
    expect(prevTrack(0, 1, 0)).toBe(0);
    expect(prevTrack(0, 1, 9000)).toBe(0);
    expect(prevTrack(0, 0, 0)).toBe(-1);
  });

  it("a Remote press is acted on once, only if new and under a minute old by the server's clock", () => {
    const now = Date.parse("2026-12-13T10:00:00Z");
    const cmd = (seq: number, at: string): RemoteCmd => ({ seq, op: "next", item: null, value: null, at });
    expect(freshCmd(cmd(5, "2026-12-13T09:59:30Z"), 4, now)).toBe(true);
    expect(freshCmd(cmd(5, "2026-12-13T09:59:30Z"), 5, now)).toBe(false);     // already applied
    expect(freshCmd(cmd(5, "2026-12-13T09:59:30Z"), 9, now)).toBe(false);     // older than what was applied
    expect(freshCmd(cmd(5, "2026-12-13T09:59:00Z"), 4, now)).toBe(false);     // exactly a minute old
    expect(freshCmd(cmd(5, "2026-12-13T09:59:00.001Z"), 4, now)).toBe(true);
    expect(freshCmd(cmd(5, "2026-12-13T09:30:00Z"), 4, now)).toBe(false);     // a TV waking up does not replay it
    expect(freshCmd(cmd(5, "not a date"), 4, now)).toBe(false);
    expect(freshCmd(cmd(5, ""), 4, now)).toBe(false);
    expect(freshCmd(null, 0, now)).toBe(false);
    expect(freshCmd(undefined, 0, now)).toBe(false);
    expect(freshCmd(cmd(1, "2026-12-13T09:59:59Z"), 0, now)).toBe(true);
  });

  it("volume is squared into a gain and held to 0 – 1", () => {
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(100)).toBe(1);
    expect(volumeToGain(50)).toBeCloseTo(0.25, 10);
    expect(volumeToGain(-20)).toBe(0);
    expect(volumeToGain(250)).toBe(1);
    expect(volumeToGain(Number.NaN)).toBe(0);
  });

  it("a fade runs 0 → 1 in and 1 → 0 out, and does not go past its ends", () => {
    expect(fadeGain(0, "in")).toBe(0); expect(fadeGain(0.5, "in")).toBe(0.5); expect(fadeGain(1, "in")).toBe(1);
    expect(fadeGain(0, "out")).toBe(1); expect(fadeGain(0.25, "out")).toBe(0.75); expect(fadeGain(1, "out")).toBe(0);
    expect(fadeGain(-1, "in")).toBe(0); expect(fadeGain(2, "in")).toBe(1);
    expect(fadeGain(-1, "out")).toBe(1); expect(fadeGain(2, "out")).toBe(0);
    expect(fadeGain(Number.NaN, "in")).toBe(0);
  });

  it("the progress bar moves on from the TV's report while playing, stops at the song's end, and stays put otherwise", () => {
    const at = Date.parse("2026-12-13T10:00:00Z");
    const np = (o: Partial<NowPlaying>): NowPlaying => ({ state: "playing", item: "s1", pos: 30, dur: 200, ...o });
    expect(progressAt(null, at, at + 5000)).toBe(0);
    expect(progressAt(undefined, at, at + 5000)).toBe(0);
    expect(progressAt(np({}), at, at + 12500)).toBeCloseTo(42.5, 10);
    expect(progressAt(np({}), at, at)).toBe(30);
    expect(progressAt(np({}), at, at + 900000)).toBe(200);              // capped at its length
    expect(progressAt(np({ pos: 250 }), at, at + 1000)).toBe(200);
    expect(progressAt(np({ dur: null }), at, at + 900000)).toBe(30 + 900);   // length unknown: not capped
    expect(progressAt(np({ state: "paused" }), at, at + 12500)).toBe(30);
    expect(progressAt(np({ state: "blocked" }), at, at + 12500)).toBe(30);
    expect(progressAt(np({ state: "ended", pos: 200 }), at, at + 12500)).toBe(200);
    expect(progressAt(np({}), at, at - 4000)).toBe(30);                 // a clock a little behind never runs it backwards
    expect(progressAt(np({}), Number.NaN, at)).toBe(30);
  });

  it("a music loop's length adds up the songs' lengths, ignoring what is missing", () => {
    const m = new Map<string, Pick<SignMedia, "duration_ms">>([["a", { duration_ms: 215000 }], ["b", { duration_ms: 180400 }], ["c", { duration_ms: null }]]);
    expect(musicSeconds(["a", "b"], m)).toBe(395);                      // 395.4 s
    expect(musicSeconds(["a", "c", "gone", "a"], m)).toBe(430);
    expect(musicSeconds([], m)).toBe(0);
    expect(musicSeconds(["gone"], m)).toBe(0);
    expect(musicSeconds(["a", "b"], new Map([["a", media("a", "video", 1500)], ["b", media("b", "video", 1500)]]))).toBe(3);   // 3.0 s rounded; works on SignMedia too
  });
});
