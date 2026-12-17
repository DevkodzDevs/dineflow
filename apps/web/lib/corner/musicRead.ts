/**
 * Staff corner music (0235) — the pure part: no React, no DOM, no database.
 *
 * `asCornerMusic` reads the answer of `corner_music()` defensively (like `asBoard` in lib/corner.ts); the rest is the arithmetic of
 * "Keep on this phone" (a 200 MB cap over every kept song, the plan to add a loop, the plan to forget one) and the small decisions
 * the screen and the engine share (which loops are playable, where a loop starts, whether the phone is on mobile data).
 */
import { musicOrder, type FeedMusic, type FeedTrack, type RepeatMode } from "@/lib/signage";

/** `corner_music()`'s `why`: the owner has music off, the TV signage add-on is off, or music plays in the break only. */
export type MusicWhy = "off" | "signage" | "break";
export type MusicChoice = { id: string; name: string; songs: number };
export type CornerMusic = {
  on: boolean;
  why: MusicWhy | null;
  loops: FeedMusic[];
  /** Every music loop of the property — the owner's only; null for anyone else. */
  choices: MusicChoice[] | null;
  next_break: string | null;
};

/** Cache Storage name for the songs kept on a phone. The `df-signage` prefix is what sw.js keeps across app updates. */
export const KEEP_CACHE = "df-signage-staff-v1";
/** localStorage key for the index of what is kept. */
export const KEEP_INDEX_KEY = "df-corner-kept-v1";
/** All kept songs together: 200 MB. */
export const KEEP_CAP_BYTES = 200 * 1024 * 1024;
/** The most music loops the owner can tick. */
export const MAX_MUSIC_LOOPS = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPEATS: readonly string[] = ["all", "one", "off"];
const WHYS: readonly string[] = ["off", "signage", "break"];
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const int0 = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0; };
const isoOrNull = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

/** One song as `corner_music` sends it. Null when it has no id or no path to play from. */
export function asTrack(v: unknown): FeedTrack | null {
  const o = rec(v);
  if (!o || typeof o.id !== "string" || !o.id || typeof o.path !== "string" || !o.path) return null;
  const dur = o.duration_ms === null || o.duration_ms === undefined ? null : int0(o.duration_ms);
  return { id: o.id, kind: "audio", path: o.path, mime: typeof o.mime === "string" ? o.mime : "audio/mpeg", bytes: int0(o.bytes), duration_ms: dur && dur > 0 ? dur : null, name: typeof o.name === "string" ? o.name : "" };
}

/** One loop; songs that do not read are dropped, and a loop left with none is no loop (null). */
export function asLoop(v: unknown): FeedMusic | null {
  const o = rec(v);
  if (!o || typeof o.id !== "string" || !o.id) return null;
  const items = (Array.isArray(o.items) ? o.items : []).map(asTrack).filter((t): t is FeedTrack => !!t);
  if (!items.length) return null;
  return {
    id: o.id,
    name: typeof o.name === "string" && o.name.trim() ? o.name : "Music",
    shuffle: o.shuffle === true,
    repeat: (typeof o.repeat === "string" && REPEATS.includes(o.repeat) ? o.repeat : "all") as RepeatMode,
    crossfade: Math.min(12, int0(o.crossfade)),
    items,
  };
}

/** `corner_music()` read defensively. Null when the answer is not one at all. */
export function asCornerMusic(v: unknown): CornerMusic | null {
  const o = rec(v);
  if (!o || typeof o.on !== "boolean") return null;
  const seen = new Set<string>();
  const loops = (Array.isArray(o.loops) ? o.loops : []).map(asLoop).filter((l): l is FeedMusic => !!l && !seen.has(l.id) && !!seen.add(l.id));
  const choices = Array.isArray(o.choices)
    ? o.choices.map(rec).filter((c): c is Record<string, unknown> => !!c && typeof c.id === "string" && UUID.test(c.id))
        .map((c) => ({ id: String(c.id), name: typeof c.name === "string" && c.name.trim() ? c.name : "Music", songs: int0(c.songs) }))
    : null;
  return {
    on: o.on,
    why: typeof o.why === "string" && WHYS.includes(o.why) ? (o.why as MusicWhy) : null,
    loops: o.on ? loops : [],
    choices,
    next_break: isoOrNull(o.next_break),
  };
}

/** The loops a person can press play on: only when music is on, and only loops with a song. */
export const playableLoops = (m: CornerMusic | null): FeedMusic[] => (m && m.on ? m.loops.filter((l) => l.items.length > 0) : []);

/** The order a loop plays in, and the place in it of `first` (an index into `items`) — the loop's own shuffle decides the order. */
export function startOrder(loop: FeedMusic, seed: number, first?: number): { order: number[]; pos: number } {
  const n = loop.items.length;
  const f = first !== undefined && Number.isInteger(first) && first >= 0 && first < n ? first : undefined;
  const order = musicOrder(n, loop.shuffle, seed, f);
  return { order, pos: f === undefined ? 0 : Math.max(0, order.indexOf(f)) };
}

/** A loop's total length in seconds, or null when a song's length is not known. */
export function loopSeconds(loop: FeedMusic): number | null {
  let ms = 0;
  for (const t of loop.items) { if (t.duration_ms === null) return null; ms += t.duration_ms; }
  return Math.round(ms / 1000);
}

export const loopBytes = (loop: FeedMusic): number => loop.items.reduce((s, t) => s + t.bytes, 0);

/** Megabytes for a line of words: "12.4 MB", "340 KB". */
export function fmtMB(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(Math.round((bytes / 1024 / 1024) * 10) / 10).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* ───────── what is kept on this phone ───────── */

/** What is kept: which songs (by media id → address and size) and which loops asked for them. A song two loops share is kept once. */
export type KeptIndex = { loops: Record<string, string[]>; tracks: Record<string, { url: string; bytes: number }> };
export const emptyKept = (): KeptIndex => ({ loops: {}, tracks: {} });

/** The index read back from localStorage; anything that does not read is an empty index, and a loop's song that is not there is dropped. */
export function asKeptIndex(v: unknown): KeptIndex {
  const o = rec(v); const out = emptyKept();
  if (!o) return out;
  const ts = rec(o.tracks) ?? {};
  for (const [id, t] of Object.entries(ts)) { const r = rec(t); if (r && typeof r.url === "string" && r.url) out.tracks[id] = { url: r.url, bytes: int0(r.bytes) }; }
  const ls = rec(o.loops) ?? {};
  for (const [id, ids] of Object.entries(ls)) {
    const list = (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string" && !!out.tracks[x]);
    if (list.length) out.loops[id] = [...new Set(list)];
  }
  // a song no loop asks for is not kept
  const used = new Set(Object.values(out.loops).flat());
  for (const id of Object.keys(out.tracks)) if (!used.has(id)) delete out.tracks[id];
  return out;
}

export const keptTotal = (idx: KeptIndex): number => Object.values(idx.tracks).reduce((s, t) => s + t.bytes, 0);
export const isTrackKept = (idx: KeptIndex, trackId: string): boolean => !!idx.tracks[trackId];
export const isLoopKept = (idx: KeptIndex, loopId: string): boolean => !!idx.loops[loopId];

/** Adding a loop: which songs still have to be downloaded, how many bytes that is, and whether the total stays under the cap. */
export function keepPlan(idx: KeptIndex, loop: FeedMusic, cap: number = KEEP_CAP_BYTES): { need: FeedTrack[]; needBytes: number; total: number; fits: boolean } {
  const need = loop.items.filter((t, i, a) => !idx.tracks[t.id] && a.findIndex((x) => x.id === t.id) === i);
  const needBytes = need.reduce((s, t) => s + t.bytes, 0);
  const total = keptTotal(idx) + needBytes;
  return { need, needBytes, total, fits: total <= cap };
}

/** The index after a loop's songs were kept (`got` = the songs that really arrived, with the address each came from). */
export function applyKeep(idx: KeptIndex, loop: FeedMusic, got: { id: string; url: string; bytes: number }[]): KeptIndex {
  const next: KeptIndex = { loops: { ...idx.loops }, tracks: { ...idx.tracks } };
  for (const g of got) next.tracks[g.id] = { url: g.url, bytes: g.bytes };
  const ids = loop.items.map((t) => t.id).filter((id, i, a) => !!next.tracks[id] && a.indexOf(id) === i);
  if (ids.length) next.loops[loop.id] = ids; else delete next.loops[loop.id];
  return next;
}

/** Forgetting a loop: the songs to delete (no other kept loop uses them) and the index without it. */
export function forgetPlan(idx: KeptIndex, loopId: string): { drop: { id: string; url: string }[]; next: KeptIndex } {
  const mine = idx.loops[loopId] ?? [];
  const next: KeptIndex = { loops: { ...idx.loops }, tracks: { ...idx.tracks } };
  delete next.loops[loopId];
  const still = new Set(Object.values(next.loops).flat());
  const drop: { id: string; url: string }[] = [];
  for (const id of mine) if (!still.has(id) && next.tracks[id]) { drop.push({ id, url: next.tracks[id].url }); delete next.tracks[id]; }
  return { drop, next };
}

/** Is a response one a cache may keep? A real answer with a body we can read — never an opaque one (its size and status are hidden). */
export const cacheable = (r: { ok: boolean; type: string; status: number }): boolean => r.ok && r.type !== "opaque" && r.type !== "opaqueredirect" && r.type !== "error" && r.status !== 206;

/** Is the phone on mobile data, or asked to save data? (`navigator.connection` — Chrome and Android only; elsewhere false.) */
export function onMobileData(conn: { type?: string; saveData?: boolean } | null | undefined): boolean {
  return !!conn && (conn.type === "cellular" || conn.saveData === true);
}

/** Songs to play from a loop when a song cannot (offline and not kept): the first that is kept, searching on from `from`. -1 when none. */
export function nextKeptPos(order: readonly number[], from: number, loop: FeedMusic, idx: KeptIndex): number {
  const n = order.length;
  for (let k = 1; k <= n; k++) { const p = (from + k) % n; if (isTrackKept(idx, loop.items[order[p]].id)) return p; }
  return -1;
}
