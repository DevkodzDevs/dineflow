import { describe, it, expect } from "vitest";
import { nextIndex, holdMs, loopSeconds, downloadOrder, staleKept, turnFor, screenStatus, fitWithin, fmtSize, fmtLength, mediaUrl, kindOf, safeFileName, weekMinuteIST, slotSpans, overlapOf, loopAt, toHM, fromHM, fmtClock, daysLabel, slotLabel, WEEK_MIN, EVERY_DAY, WEEKDAYS, WEEKEND, type SignMedia } from "./signage";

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
