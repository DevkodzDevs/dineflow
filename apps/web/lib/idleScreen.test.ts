import { describe, expect, it } from "vitest";
import { IDLE_AFTER, IDLE_DEFAULT, IDLE_PICTURES, IDLE_STYLES, MADZ_IDLE, idleAllowedOn, idleMs, isPainting, parseIdle } from "./idleScreen";
import { eachLetter, letterSize, type DrawnPicture } from "./idleScenes";

describe("the idle screen's setting", () => {
  it("offers Off, 10 seconds, 5, 10 and 20 minutes, and is off by default", () => {
    expect(IDLE_AFTER.map((a) => a.key)).toEqual(["off", "10s", "5m", "10m", "20m"]);
    expect(idleMs("off")).toBe(0);
    expect(idleMs("10s")).toBe(10_000);
    expect(idleMs("5m")).toBe(300_000);
    expect(idleMs("20m")).toBe(1_200_000);
    expect(IDLE_DEFAULT).toEqual({ after: "off", picture: "calm", style: "paint" });
  });
  it("reads what was stored, and falls back to off for anything broken or unknown", () => {
    expect(parseIdle(JSON.stringify({ after: "10s", picture: "kitchen", style: "paint" }))).toEqual({ after: "10s", picture: "kitchen", style: "paint" });
    expect(parseIdle(JSON.stringify({ after: "5m", picture: "ronin", style: "letters" }))).toEqual({ after: "5m", picture: "ronin", style: "letters" });
    expect(parseIdle(null)).toEqual(IDLE_DEFAULT);
    expect(parseIdle("not json")).toEqual(IDLE_DEFAULT);
    expect(parseIdle(JSON.stringify({ after: "3h", picture: "samurai", style: "neon" }))).toEqual(IDLE_DEFAULT);
    expect(parseIdle(JSON.stringify({ after: "5m" }))).toEqual({ after: "5m", picture: "calm", style: "paint" });
  });
  it("keeps what a device saved before the paintings came (no style): Calm night is now the painting, as a picture", () => {
    expect(parseIdle(JSON.stringify({ after: "10m", picture: "calm" }))).toEqual({ after: "10m", picture: "calm", style: "paint" });
    expect(parseIdle(JSON.stringify({ after: "20m", picture: "kitchen" }))).toEqual({ after: "20m", picture: "kitchen", style: "paint" });
  });
  it("offers four pictures; the two paintings have a style, Painting or Letters; Autumn tree is kept", () => {
    expect(IDLE_PICTURES.map((p) => p.key)).toEqual(["calm", "kitchen", "ronin", "tree"]);
    expect(isPainting("tree")).toBe(false);
    expect(parseIdle(JSON.stringify({ after: "5m", picture: "tree", style: "paint" }))).toEqual({ after: "5m", picture: "tree", style: "paint" });
    expect(IDLE_STYLES.map((p) => p.key)).toEqual(["paint", "letters"]);
    expect(isPainting("calm")).toBe(true);
    expect(isPainting("ronin")).toBe(true);
    expect(isPainting("kitchen")).toBe(false);
  });
  it("keeps Madz's own screen as a separate choice: not one of the four pictures, no style, and remembered", () => {
    expect(IDLE_PICTURES.some((p) => (p.key as string) === MADZ_IDLE.key)).toBe(false);
    expect(isPainting("madz")).toBe(false);
    expect(parseIdle(JSON.stringify({ after: "5m", picture: "madz", style: "paint" }))).toEqual({ after: "5m", picture: "madz", style: "paint" });
  });
  it("never covers the kitchen, the order board, the guests' QR, scanning, voice, a game, the lock or a bill being taken", () => {
    for (const p of ["/kitchen", "/kitchen/board", "/pulse/qr", "/scan", "/voice", "/corner/play", "/corner/play/rush", "/lock", "/billing/9f1c", "/billing/local"])
      expect(idleAllowedOn(p), p).toBe(false);
    for (const p of ["/orders", "/orders/new", "/billing", "/frontdesk", "/dashboard", "/corner", "/me", "/kitchenette", "/pulse"])
      expect(idleAllowedOn(p), p).toBe(true);
  });
});

describe("the drawn picture (Restaurant)", () => {
  const DRAWN: DrawnPicture[] = ["kitchen"];
  const count = (picture: DrawnPicture, w: number, h: number, t: number) => {
    let n = 0, bad = 0;
    const keys = new Set<number>();
    eachLetter(picture, w, h, t, (x, y, ch, key) => {
      n++; keys.add(key);
      if (!Number.isFinite(x) || !Number.isFinite(y) || ch.length !== 1 || x < 0 || y < 0 || x > w || y > h) bad++;
    });
    return { n, bad, colours: keys.size };
  };
  it("draw on a till, an iPad and an upright phone, every letter on the screen", () => {
    for (const key of DRAWN)
      for (const [w, h] of [[1920, 1080], [1194, 834], [834, 1194], [412, 915]]) {
        const r = count(key, w, h, 31.5);
        expect(r.bad, `${key} ${w}×${h}`).toBe(0);
        expect(r.n, `${key} ${w}×${h}`).toBeGreaterThan(600);
        expect(r.colours, `${key} ${w}×${h}`).toBeGreaterThan(5);
      }
  });
  it("move: two moments apart draw differently", () => {
    for (const key of DRAWN) {
      const a: string[] = [], b: string[] = [];
      eachLetter(key, 412, 915, 30, (x, y, ch) => a.push(`${x},${y},${ch}`));
      eachLetter(key, 412, 915, 33, (x, y, ch) => b.push(`${x},${y},${ch}`));
      expect(a.join("|")).not.toBe(b.join("|"));
    }
  });
  it("keep the same detail on every screen: about the same number of letters on a phone as on a till", () => {
    const cells = (w: number, h: number) => { const c = letterSize(w, h); return Math.ceil(w / (c * 0.62)) * Math.ceil(h / c); };
    const till = cells(1440, 900), phone = cells(412, 915);
    expect(Math.abs(till - phone) / till).toBeLessThan(0.25);
    expect(letterSize(412, 915)).toBeGreaterThanOrEqual(6);
    expect(letterSize(3840, 2160)).toBeLessThanOrEqual(18);
  });
});
