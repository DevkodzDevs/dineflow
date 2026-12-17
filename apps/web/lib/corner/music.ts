"use client";
/**
 * Staff corner music (0235) — the player.
 *
 * ONE `HTMLAudioElement` lives in this module, so a song goes on playing when the person moves from the Corner to another screen
 * (a page component unmounting stops nothing; the module stays). The screen reads the state through `useCornerMusic()`
 * (useSyncExternalStore) and acts through the exported functions.
 *
 *  • Order, shuffle and repeat are the loop's own (signage.ts `musicOrder`, `nextTrack`, `prevTrack`) — the person does not choose.
 *    A song that ends by itself follows the loop's repeat; Next and Previous always move.
 *  • A browser may refuse sound before a tap: play() rejected with NotAllowedError is `blocked` until the next press of play.
 *  • Lock-screen and headset controls: Media Session metadata and play / pause / next / previous / seek handlers, and on an iPhone the
 *    "playback" audio session (as notify.ts does) so the ring / silent switch does not mute it.
 *  • Keep on this phone: a loop's songs are put in Cache Storage `df-signage-staff-v1` (sw.js keeps every `df-signage*` cache across
 *    app updates) up to 200 MB in all, and a kept song plays from a blob URL — so it plays with no connection at all. Never an opaque
 *    response. What is kept is listed in localStorage (`df-corner-kept-v1`), the arithmetic is in musicRead.ts.
 */
import { useSyncExternalStore } from "react";
import { mediaUrl, nextTrack, prevTrack, songTitle, hashSeed, type FeedMusic, type FeedTrack } from "@/lib/signage";
import {
  KEEP_CACHE, KEEP_CAP_BYTES, KEEP_INDEX_KEY, applyKeep, asKeptIndex, cacheable, emptyKept, forgetPlan, isTrackKept, keepPlan, keptTotal,
  nextKeptPos, onMobileData, startOrder, type KeptIndex,
} from "./musicRead";

export type CornerMusicState = {
  loop: FeedMusic | null;       // the loop on (its songs as the database sent them)
  track: FeedTrack | null;      // the song on
  playing: boolean;
  position: number;             // seconds into the song (whole seconds)
  duration: number;             // seconds; 0 until known
  blocked: boolean;             // the browser wants a tap before it plays
  error: string | null;
  volume: number;               // 0 to 1
  rev: number;                  // rises when what is kept changes (so a screen redraws its switches)
};

const INITIAL: CornerMusicState = { loop: null, track: null, playing: false, position: 0, duration: 0, blocked: false, error: null, volume: 1, rev: 0 };

/* ───────── the module's one player ───────── */
let au: HTMLAudioElement | null = null;
let loops: FeedMusic[] = [];
let loop: FeedMusic | null = null;
let order: number[] = [];
let pos = 0;
let seed = 0;
let wantPlay = false;
let blocked = false;
let error: string | null = null;
let volume = 1;
let rev = 0;
let loadedId: string | null = null;     // the song whose source the element holds
let objectUrl: string | null = null;
let token = 0;
let failures = 0;
let keptIdx: KeptIndex = emptyKept();
let keptRead = false;
let snap: CornerMusicState = INITIAL;
const subs = new Set<() => void>();

const cur = (): FeedTrack | null => (loop ? loop.items[order[pos]] ?? null : null);
const supabaseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const urlOf = (t: FeedTrack) => mediaUrl(supabaseUrl(), t.path);

function rebuild() {
  const t = cur();
  const a = au;
  const position = a ? Math.floor(a.currentTime || 0) : 0;
  const dur = a && Number.isFinite(a.duration) ? a.duration : t?.duration_ms ? t.duration_ms / 1000 : 0;
  const playing = !!a && !a.paused && !a.ended && wantPlay;
  const n: CornerMusicState = { loop, track: t, playing, position, duration: Math.round(dur * 10) / 10, blocked, error, volume, rev };
  const o = snap;
  if (o.loop === n.loop && o.track === n.track && o.playing === n.playing && o.position === n.position && o.duration === n.duration && o.blocked === n.blocked && o.error === n.error && o.volume === n.volume && o.rev === n.rev) return;
  snap = n;
  for (const f of subs) f();
}

function readKept() {
  if (keptRead) return;
  keptRead = true;
  try { keptIdx = asKeptIndex(JSON.parse(localStorage.getItem(KEEP_INDEX_KEY) ?? "null")); } catch { keptIdx = emptyKept(); }
}
function writeKept() {
  try { localStorage.setItem(KEEP_INDEX_KEY, JSON.stringify(keptIdx)); } catch { /* private mode: kept for this visit only */ }
  rev++; rebuild();
}

/* ───────── the element, media session, iOS session ───────── */
function ensure(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (au) return au;
  readKept();
  try { const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession; if (s && s.type !== "playback") s.type = "playback"; } catch { /* not this browser */ }
  const a = new Audio();
  a.preload = "auto"; a.setAttribute("playsinline", "");
  a.volume = volume;
  a.addEventListener("playing", () => { failures = 0; blocked = false; error = null; mediaState(); rebuild(); });
  a.addEventListener("pause", () => { mediaState(); rebuild(); });
  a.addEventListener("timeupdate", () => { rebuild(); });
  a.addEventListener("durationchange", () => { rebuild(); mediaPosition(); });
  a.addEventListener("seeked", () => { mediaPosition(); rebuild(); });
  a.addEventListener("ended", onEnded);
  a.addEventListener("error", () => { if (a.getAttribute("src")) onBroken(); });
  au = a;
  const ms = mediaSession();
  if (ms) {
    const on = (name: MediaSessionAction, fn: MediaSessionActionHandler) => { try { ms.setActionHandler(name, fn); } catch { /* an action this browser does not have */ } };
    on("play", () => { play(); });
    on("pause", () => pause());
    on("nexttrack", () => next());
    on("previoustrack", () => prev());
    on("seekto", (d) => { if (typeof d.seekTime === "number") seek(d.seekTime); });
  }
  return a;
}
const mediaSession = (): MediaSession | null => (typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null);
function mediaMeta() {
  const ms = mediaSession(); const t = cur();
  if (!ms) return;
  try {
    if (!t || typeof MediaMetadata === "undefined") { ms.metadata = null; return; }
    ms.metadata = new MediaMetadata({ title: songTitle(t.name), artist: loop?.name ?? "", album: "DineFlow staff music" });
  } catch { /* no metadata here */ }
}
function mediaState() { const ms = mediaSession(); if (ms && au) { try { ms.playbackState = au.paused ? "paused" : "playing"; } catch { /* ignore */ } } }
function mediaPosition() {
  const ms = mediaSession();
  if (!ms || !au || !Number.isFinite(au.duration) || au.duration <= 0) return;
  try { ms.setPositionState({ duration: au.duration, position: Math.min(au.currentTime || 0, au.duration), playbackRate: au.playbackRate || 1 }); } catch { /* not supported */ }
}

/* ───────── choosing and loading a song ───────── */
function release() { if (objectUrl) { try { URL.revokeObjectURL(objectUrl); } catch { /* ignore */ } objectUrl = null; } }

/** The address to play a song from: the kept copy as a blob URL, else the network. Null when it is neither (offline, not kept). */
async function sourceFor(t: FeedTrack): Promise<string | null> {
  if (isTrackKept(keptIdx, t.id) && typeof caches !== "undefined") {
    try {
      const c = await caches.open(KEEP_CACHE);
      const r = await c.match(keptIdx.tracks[t.id].url);
      if (r) { release(); objectUrl = URL.createObjectURL(await r.blob()); return objectUrl; }
    } catch { /* fall through to the network */ }
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  return urlOf(t);
}

async function loadCurrent(resumeAt = 0) {
  const a = ensure(); const t = cur();
  if (!a || !t) return;
  const my = ++token;
  const src = await sourceFor(t);
  if (my !== token) return;
  if (!src) {
    // offline and not kept: the next kept song, or a plain word
    const p = loop ? nextKeptPos(order, pos, loop, keptIdx) : -1;
    if (p >= 0 && p !== pos) { pos = p; mediaMeta(); void loadCurrent(); return; }
    error = "This song is not kept on this phone, and there is no connection."; wantPlay = false; a.pause(); rebuild(); return;
  }
  loadedId = t.id; a.src = src;
  if (resumeAt > 0.5) a.addEventListener("loadedmetadata", () => { try { a.currentTime = resumeAt; } catch { /* not seekable yet */ } }, { once: true });
  mediaMeta(); error = null; rebuild();
  if (wantPlay) void start();
}

function start(): Promise<void> {
  const a = ensure();
  if (!a) return Promise.resolve();
  let p: Promise<void> | undefined;
  try { p = a.play(); } catch { p = undefined; }
  return (p ?? Promise.resolve()).then(() => { blocked = false; mediaState(); rebuild(); }).catch((e: unknown) => {
    const name = (e as { name?: string } | null)?.name;
    if (name === "NotAllowedError") { blocked = true; rebuild(); }
    else if (name !== "AbortError") onBroken();
  });
}

function onBroken() {
  failures++;
  if (!loop || failures >= Math.max(1, loop.items.length)) { error = "The songs could not be played. Check the connection and try again."; wantPlay = false; failures = 0; try { au?.pause(); } catch { /* ignore */ } rebuild(); return; }
  pos = nextTrack(pos, order.length, "all", true); loadedId = null; mediaMeta(); void loadCurrent();
}

function onEnded() {
  if (!loop) return;
  const np = nextTrack(pos, order.length, loop.repeat, false);
  if (np < 0) { wantPlay = false; pos = 0; loadedId = null; mediaState(); rebuild(); return; }   // Play once: the loop has played out
  if (np === pos && au) { try { au.currentTime = 0; } catch { /* reload below */ } void start(); return; }
  pos = np; loadedId = null; mediaMeta(); void loadCurrent();
}

/* ───────── actions ───────── */

/** Hand the engine the loops the database allowed. A loop on that is gone, or whose song is gone, stops; otherwise nothing is interrupted. */
export function load(next: FeedMusic[]) {
  loops = next;
  if (!loop) { rebuild(); return; }
  const fresh = next.find((l) => l.id === loop!.id);
  const t = cur();
  const idx = fresh && t ? fresh.items.findIndex((x) => x.id === t.id) : -1;
  if (!fresh || idx < 0) { stop(); return; }
  loop = fresh;
  const o = startOrder(fresh, seed, idx);
  order = o.order; pos = o.pos;
  rebuild();
}

/** Stop and forget what was on. */
export function stop() {
  token++; wantPlay = false; blocked = false; loop = null; order = []; pos = 0; loadedId = null; error = null; failures = 0;
  if (au) { au.pause(); au.removeAttribute("src"); try { au.load(); } catch { /* ignore */ } }
  release(); mediaMeta(); mediaState(); rebuild();
}

/** Play: `loopId` (and `index`, the song's place in the loop's list) picks what; with neither it carries on, or starts the first loop. */
export function play(loopId?: string, index?: number): Promise<void> {
  const a = ensure();
  if (!a) return Promise.resolve();
  error = null; wantPlay = true;
  if (loopId !== undefined || !loop) {
    const l = loopId !== undefined ? loops.find((x) => x.id === loopId) : loops[0];
    if (!l) { wantPlay = false; error = "That music is not available."; rebuild(); return Promise.resolve(); }
    if (!loop || loop.id !== l.id || index !== undefined) {
      if (!seed || !loop || loop.id !== l.id) seed = hashSeed(`${l.id}:${Date.now()}`);
      loop = l; const o = startOrder(l, seed, index); order = o.order; pos = o.pos; loadedId = null; failures = 0;
    }
  }
  const t = cur();
  if (!t) { wantPlay = false; rebuild(); return Promise.resolve(); }
  mediaMeta();
  if (loadedId !== t.id || !a.getAttribute("src")) { rebuild(); return loadCurrent(); }
  // the song is loaded: a rejected play (needs a tap) leaves `blocked`; a press on "Tap to start" lands here
  if (a.ended) { try { a.currentTime = 0; } catch { /* ignore */ } }
  return start();
}

export function pause() {
  wantPlay = false; blocked = false;
  if (au) au.pause();
  mediaState(); rebuild();
}

export function toggle(): Promise<void> {
  if (au && !au.paused && wantPlay) { pause(); return Promise.resolve(); }
  return play();
}

function moveTo(p: number) {
  if (!loop || p < 0) return;
  pos = p; loadedId = null; failures = 0; wantPlay = true; error = null; mediaMeta(); rebuild(); void loadCurrent();
}
export function next() { if (loop) moveTo(nextTrack(pos, order.length, loop.repeat, true)); }
export function prev() {
  if (!loop || !au) return;
  const p = prevTrack(pos, order.length, (au.currentTime || 0) * 1000);
  if (p === pos) { try { au.currentTime = 0; } catch { /* nothing loaded */ } wantPlay = true; void start(); rebuild(); } else moveTo(p);
}
export function seek(seconds: number) {
  if (!au || !loop || !Number.isFinite(seconds)) return;
  const max = Number.isFinite(au.duration) && au.duration > 0 ? au.duration : Infinity;
  try { au.currentTime = Math.min(Math.max(0, seconds), max); } catch { /* not seekable yet */ }
  mediaPosition(); rebuild();
}
export function setVolume(v: number) {
  volume = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 1));
  if (au) { try { au.volume = volume; } catch { /* the device's volume is fixed (iOS) */ } }
  rebuild();
}

/* ───────── keep on this phone ───────── */

export type KeepResult = { ok: boolean; reason?: "mobile" | "cap" | "storage" | "failed"; kept: number; total: number; mobile: boolean; over?: number };

/** Is the phone on mobile data (or asked to save data)? The screen warns before it keeps a loop. */
export function onMobile(): boolean {
  try { return onMobileData((navigator as unknown as { connection?: { type?: string; saveData?: boolean } }).connection); } catch { return false; }
}

/** All the bytes kept on this phone, from the index. */
export function keptBytes(): number { readKept(); return keptTotal(keptIdx); }
/** Is this song (media id) kept on this phone? */
export function isKept(trackId: string): boolean { readKept(); return isTrackKept(keptIdx, trackId); }
/** Is every song of this loop kept? */
export function isLoopFullyKept(l: FeedMusic): boolean { readKept(); return l.items.length > 0 && l.items.every((t) => isTrackKept(keptIdx, t.id)); }

/**
 * Keep a loop's songs. On mobile data it fetches nothing and answers `reason: "mobile"` unless `mobileOk` says the person agreed.
 * Over the 200 MB cap it answers `reason: "cap"` and `over` (bytes). A song that cannot be fetched (or arrives opaque) is skipped;
 * if nothing at all could be kept the answer is `failed`. What did arrive is kept.
 */
export async function keepLoop(l: FeedMusic, opts: { mobileOk?: boolean } = {}): Promise<KeepResult> {
  readKept();
  const mobile = onMobile();
  const total = l.items.length;
  if (typeof caches === "undefined") return { ok: false, reason: "storage", kept: 0, total, mobile };
  if (mobile && !opts.mobileOk) return { ok: false, reason: "mobile", kept: 0, total, mobile };
  const plan = keepPlan(keptIdx, l, KEEP_CAP_BYTES);
  if (!plan.fits) return { ok: false, reason: "cap", kept: 0, total, mobile, over: plan.total - KEEP_CAP_BYTES };
  let cache: Cache;
  try { cache = await caches.open(KEEP_CACHE); } catch { return { ok: false, reason: "storage", kept: 0, total, mobile }; }
  const got: { id: string; url: string; bytes: number }[] = [];
  for (const t of plan.need) {
    const url = urlOf(t);
    try {
      const r = await fetch(url, { mode: "cors", cache: "no-store" });
      if (!cacheable(r)) continue;
      const blob = await r.clone().blob();
      await cache.put(url, r);
      got.push({ id: t.id, url, bytes: blob.size || t.bytes });
    } catch { /* this song did not arrive (or storage is full): skip it, keep the rest */ }
  }
  const have = l.items.filter((t) => isTrackKept(keptIdx, t.id) || got.some((g) => g.id === t.id)).length;
  if (!got.length && plan.need.length) return { ok: false, reason: "failed", kept: have, total, mobile };
  keptIdx = applyKeep(keptIdx, l, got);
  writeKept();
  return { ok: have === total, reason: have === total ? undefined : "failed", kept: have, total, mobile };
}

/** Forget a loop: its songs go from the phone, except those another kept loop also uses. */
export async function forgetLoop(loopId: string): Promise<void> {
  readKept();
  const plan = forgetPlan(keptIdx, loopId);
  keptIdx = plan.next;
  if (typeof caches !== "undefined" && plan.drop.length) {
    try { const c = await caches.open(KEEP_CACHE); await Promise.all(plan.drop.map((d) => c.delete(d.url))); } catch { /* the list is right; the files go at the next clean-up */ }
  }
  writeKept();
}

/* ───────── the hook ───────── */
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const getSnapshot = () => snap;
const getServerSnapshot = () => INITIAL;

/** The player's state, live. The actions are the module's exports: `load`, `play`, `pause`, `toggle`, `next`, `prev`, `seek`, `setVolume`. */
export function useCornerMusic(): CornerMusicState & { load: typeof load; play: typeof play; pause: typeof pause; toggle: typeof toggle; next: typeof next; prev: typeof prev; seek: typeof seek; setVolume: typeof setVolume } {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { ...s, load, play, pause, toggle, next, prev, seek, setVolume };
}
