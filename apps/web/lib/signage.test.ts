import { describe, it, expect } from "vitest";
import { nextIndex, holdMs, loopSeconds, downloadOrder, staleKept, turnFor, screenStatus, fitWithin, fmtSize, fmtLength, mediaUrl, kindOf, safeFileName, type SignMedia } from "./signage";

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
