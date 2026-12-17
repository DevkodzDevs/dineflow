import { describe, expect, it } from "vitest";
import {
  asCornerMusic, asKeptIndex, applyKeep, forgetPlan, keepPlan, keptTotal, emptyKept, cacheable, onMobileData, playableLoops, startOrder,
  loopBytes, loopSeconds, fmtMB, nextKeptPos, isLoopKept, isTrackKept, KEEP_CAP_BYTES, KEEP_CACHE,
} from "./musicRead";
import type { FeedMusic } from "@/lib/signage";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const song = (n: number, bytes = 1000, ms: number | null = 60000) => ({ id: U(n), kind: "audio", path: `p/${n}.mp3`, mime: "audio/mpeg", bytes, duration_ms: ms, name: `0${n} - Song_${n}.mp3` });
const loop = (n: number, songs: number[], extra: Record<string, unknown> = {}) => ({ id: U(100 + n), name: `Loop ${n}`, shuffle: false, repeat: "all", crossfade: 0, items: songs.map((s) => song(s)), ...extra });
const fl = (n: number, songs: number[], extra: Record<string, unknown> = {}) => asCornerMusic({ on: true, loops: [loop(n, songs, extra)] })!.loops[0] as FeedMusic;

describe("asCornerMusic", () => {
  it("reads a full answer", () => {
    const m = asCornerMusic({ on: true, why: null, loops: [loop(1, [1, 2], { shuffle: true, repeat: "one", crossfade: 3 })], choices: null, next_break: null })!;
    expect(m.on).toBe(true);
    expect(m.why).toBeNull();
    expect(m.loops).toHaveLength(1);
    expect(m.loops[0]).toMatchObject({ shuffle: true, repeat: "one", crossfade: 3 });
    expect(m.loops[0].items.map((t) => t.id)).toEqual([U(1), U(2)]);
    expect(m.choices).toBeNull();
  });
  it("is null for something that is not an answer", () => {
    for (const v of [null, undefined, 3, "x", [], {}, { on: "yes" }]) expect(asCornerMusic(v)).toBeNull();
  });
  it("reads the three reasons, with the loops left out and the break time kept", () => {
    expect(asCornerMusic({ on: false, why: "off", loops: [] })!.why).toBe("off");
    expect(asCornerMusic({ on: false, why: "signage", loops: [] })!.why).toBe("signage");
    const b = asCornerMusic({ on: false, why: "break", loops: [loop(1, [1])], next_break: "2026-12-17T09:30:00Z" })!;
    expect(b.why).toBe("break");
    expect(b.next_break).toBe("2026-12-17T09:30:00Z");
    expect(b.loops).toEqual([]); // a refused answer carries no songs, even if one slipped in
    expect(asCornerMusic({ on: false, why: "nonsense" })!.why).toBeNull();
    expect(asCornerMusic({ on: false, why: "break", next_break: "not a time" })!.next_break).toBeNull();
  });
  it("drops songs that do not read, and a loop left with none", () => {
    const m = asCornerMusic({ on: true, loops: [
      { ...loop(1, [1]), items: [song(1), { id: "x" }, null, { id: U(9), path: "" }, 7] },
      { ...loop(2, []), items: [] },
      { name: "no id", items: [song(3)] },
      { ...loop(3, [4]), items: null },
    ] })!;
    expect(m.loops).toHaveLength(1);
    expect(m.loops[0].items).toHaveLength(1);
  });
  it("defaults what is missing or wrong: repeat all, no shuffle, a name, no length", () => {
    const l = asCornerMusic({ on: true, loops: [{ id: U(1), name: "  ", repeat: "forever", shuffle: "yes", items: [{ id: U(2), path: "a.mp3", bytes: -5, duration_ms: 0 }] }] })!.loops[0];
    expect(l.repeat).toBe("all");
    expect(l.shuffle).toBe(false);
    expect(l.name).toBe("Music");
    expect(l.items[0]).toMatchObject({ bytes: 0, duration_ms: null, mime: "audio/mpeg", kind: "audio" });
  });
  it("keeps the first of two loops with one id", () => {
    const m = asCornerMusic({ on: true, loops: [loop(1, [1]), loop(1, [2])] })!;
    expect(m.loops).toHaveLength(1);
    expect(m.loops[0].items[0].id).toBe(U(1));
  });
  it("reads the owner's choices, and refuses ones without a real id", () => {
    const m = asCornerMusic({ on: true, loops: [], choices: [{ id: U(5), name: "Evening", songs: 12 }, { id: "nope", name: "x", songs: 1 }, { id: U(6), songs: "3" }, null] })!;
    expect(m.choices).toEqual([{ id: U(5), name: "Evening", songs: 12 }, { id: U(6), name: "Music", songs: 3 }]);
    expect(asCornerMusic({ on: true, loops: [], choices: [] })!.choices).toEqual([]);
  });
});

describe("which loops are playable", () => {
  it("none when music is off or the answer is missing", () => {
    expect(playableLoops(null)).toEqual([]);
    expect(playableLoops(asCornerMusic({ on: false, why: "off", loops: [] }))).toEqual([]);
  });
  it("the loops with a song, when on", () => {
    expect(playableLoops(asCornerMusic({ on: true, loops: [loop(1, [1]), loop(2, [2, 3])] })).map((l) => l.items.length)).toEqual([1, 2]);
  });
});

describe("startOrder", () => {
  it("is the listed order, starting where asked", () => {
    const l = fl(1, [1, 2, 3, 4]);
    expect(startOrder(l, 7)).toEqual({ order: [0, 1, 2, 3], pos: 0 });
    expect(startOrder(l, 7, 2)).toEqual({ order: [0, 1, 2, 3], pos: 2 });
    expect(startOrder(l, 7, 99)).toEqual({ order: [0, 1, 2, 3], pos: 0 });
  });
  it("a shuffle holds every song once and begins with the chosen one", () => {
    const l = fl(1, [1, 2, 3, 4, 5, 6], { shuffle: true });
    const s = startOrder(l, 12345, 3);
    expect([...s.order].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(s.order[s.pos]).toBe(3);
    expect(startOrder(l, 12345, 3)).toEqual(s); // the same seed is the same run
  });
});

describe("lengths and sizes", () => {
  it("adds up a loop, or says it does not know", () => {
    expect(loopSeconds(fl(1, [1, 2]))).toBe(120);
    expect(loopSeconds(asCornerMusic({ on: true, loops: [{ ...loop(1, [1]), items: [song(1, 10, null)] }] })!.loops[0])).toBeNull();
    expect(loopBytes(fl(1, [1, 2, 3]))).toBe(3000);
  });
  it("writes sizes", () => {
    expect(fmtMB(500)).toBe("1 KB");
    expect(fmtMB(340 * 1024)).toBe("340 KB");
    expect(fmtMB(12.44 * 1024 * 1024)).toBe("12.4 MB");
  });
});

describe("keeping songs on the phone", () => {
  const MB = 1024 * 1024;
  const big = (n: number, songs: number[], mb: number) => asCornerMusic({ on: true, loops: [{ ...loop(n, songs), items: songs.map((s) => song(s, mb * MB)) }] })!.loops[0] as FeedMusic;

  it("names the cache the service worker keeps, and the cap is 200 MB", () => {
    expect(KEEP_CACHE.startsWith("df-signage")).toBe(true);
    expect(KEEP_CAP_BYTES).toBe(200 * MB);
  });
  it("plans a first loop: everything is to fetch", () => {
    const p = keepPlan(emptyKept(), big(1, [1, 2], 5));
    expect(p.need).toHaveLength(2);
    expect(p.needBytes).toBe(10 * MB);
    expect(p.total).toBe(10 * MB);
    expect(p.fits).toBe(true);
  });
  it("refuses over the cap, and accepts exactly the cap", () => {
    expect(keepPlan(emptyKept(), big(1, [1, 2], 101)).fits).toBe(false);
    expect(keepPlan(emptyKept(), big(1, [1, 2], 100)).fits).toBe(true);
  });
  it("counts what is already kept against the cap", () => {
    const a = big(1, [1, 2], 90);
    const idx = applyKeep(emptyKept(), a, a.items.map((t) => ({ id: t.id, url: `u/${t.id}`, bytes: t.bytes })));
    expect(keptTotal(idx)).toBe(180 * MB);
    expect(keepPlan(idx, big(2, [3], 30)).fits).toBe(false);
    expect(keepPlan(idx, big(2, [3], 20)).fits).toBe(true);
  });
  it("does not fetch a song twice when two loops share it", () => {
    const a = big(1, [1, 2], 5), b = big(2, [2, 3], 5);
    const idx = applyKeep(emptyKept(), a, a.items.map((t) => ({ id: t.id, url: `u/${t.id}`, bytes: t.bytes })));
    const p = keepPlan(idx, b);
    expect(p.need.map((t) => t.id)).toEqual([U(3)]);
    expect(p.total).toBe(15 * MB);
  });
  it("forgetting a loop drops only the songs no other kept loop uses", () => {
    const a = big(1, [1, 2], 5), b = big(2, [2, 3], 5);
    let idx = applyKeep(emptyKept(), a, a.items.map((t) => ({ id: t.id, url: `u/${t.id}`, bytes: t.bytes })));
    idx = applyKeep(idx, b, [{ id: U(3), url: `u/${U(3)}`, bytes: 5 * MB }]);
    expect(isLoopKept(idx, a.id)).toBe(true);
    const f = forgetPlan(idx, a.id);
    expect(f.drop.map((d) => d.id)).toEqual([U(1)]);
    expect(isTrackKept(f.next, U(2))).toBe(true);
    expect(isLoopKept(f.next, a.id)).toBe(false);
    expect(keptTotal(f.next)).toBe(10 * MB);
    expect(forgetPlan(f.next, b.id).drop.map((d) => d.id).sort()).toEqual([U(2), U(3)].sort());
    expect(forgetPlan(idx, "unknown").drop).toEqual([]);
  });
  it("a loop where nothing arrived is not kept", () => {
    const a = big(1, [1], 5);
    expect(isLoopKept(applyKeep(emptyKept(), a, []), a.id)).toBe(false);
  });
  it("reads the saved index defensively", () => {
    expect(asKeptIndex(null)).toEqual(emptyKept());
    expect(asKeptIndex("junk")).toEqual(emptyKept());
    const idx = asKeptIndex({ tracks: { a: { url: "u/a", bytes: 5 }, b: { url: "", bytes: 1 }, c: { url: "u/c", bytes: "x" } }, loops: { L: ["a", "b", "zzz", "a"], M: [] } });
    expect(Object.keys(idx.tracks).sort()).toEqual(["a"]); // b has no address; c is not asked for by a loop
    expect(idx.loops).toEqual({ L: ["a"] });
  });
  it("finds the next kept song when offline", () => {
    const l = fl(1, [1, 2, 3, 4]);
    const idx = applyKeep(emptyKept(), l, [{ id: U(3), url: "u3", bytes: 1 }]);
    expect(nextKeptPos([0, 1, 2, 3], 0, l, idx)).toBe(2);
    expect(nextKeptPos([0, 1, 2, 3], 2, l, idx)).toBe(2); // goes all the way round to itself
    expect(nextKeptPos([0, 1, 2, 3], 0, l, emptyKept())).toBe(-1);
  });
});

describe("cache and connection decisions", () => {
  it("never caches an opaque, partial or failed response", () => {
    expect(cacheable({ ok: true, type: "basic", status: 200 })).toBe(true);
    expect(cacheable({ ok: true, type: "cors", status: 200 })).toBe(true);
    expect(cacheable({ ok: false, type: "opaque", status: 0 })).toBe(false);
    expect(cacheable({ ok: true, type: "opaque", status: 200 })).toBe(false);
    expect(cacheable({ ok: true, type: "basic", status: 206 })).toBe(false);
    expect(cacheable({ ok: false, type: "basic", status: 404 })).toBe(false);
  });
  it("warns on mobile data or data saver", () => {
    expect(onMobileData(undefined)).toBe(false);
    expect(onMobileData({ type: "wifi" })).toBe(false);
    expect(onMobileData({ type: "cellular" })).toBe(true);
    expect(onMobileData({ type: "wifi", saveData: true })).toBe(true);
  });
});
