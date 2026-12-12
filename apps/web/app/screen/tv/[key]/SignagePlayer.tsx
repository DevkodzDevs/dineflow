"use client";
/* eslint-disable @next/next/no-img-element -- the property's own uploads on the storage host; a plain img/video keeps the TV free of next/image */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { RELOAD_MS, DIRECT_REST_MS } from "@/lib/screenFeed";
import { SIGN_POLL_MS, SIGN_POLL_FAST_MS, KEY_RE, TOPIC_RE, mediaUrl, nextIndex, holdMs, downloadOrder, staleKept, turnFor, loopAt, volumeToGain, songTitle, type SignFeed, type FeedItem, type FeedSame, type RemoteState, type RemoteCmd, type Transition, type Fit } from "@/lib/signage";
import { joinLine } from "@/lib/signageLine";
import { useMusic } from "./useMusic";
import { NowPlaying } from "./NowPlaying";

/**
 * The signage TV (0218). It plays the loop the screen is set to, full screen: a picture for its seconds, a video to its end,
 * then the next — round and round (Loop forever) or stopping on the last (Play once).
 *
 *  • Every file is downloaded once and kept on the TV (the browser's Cache Storage). A 30 MB video looping every two
 *    minutes would otherwise be fetched ~700 times a day — Supabase Free allows 5 GB of downloads a month for every
 *    property together. Kept files also keep the loop playing when the internet drops. Files the loop no longer has
 *    are deleted from the TV. Without Cache Storage (an old browser, plain http) each file streams from the address.
 *    The app's service worker leaves the df-signage cache alone (sw.js activate); every ten minutes the player checks its
 *    files are still there and fetches any that are not. A file the device has no room to keep (put refused) is not
 *    fetched again to keep — it plays from its address — so a full TV does not pull it again every minute.
 *  • A file plays once it is on the TV; until the first one is, the screen says "Getting ready… 1 of 4".
 *  • Every 30 s it asks for its feed with the version it has (a few bytes when nothing changed): a change made in
 *    Settings reaches the TV within half a minute, a new loop starts from its first step. The database's API is asked
 *    first; the app's own route (/api/screen/tv/<key>) answers when that cannot be reached.
 *  • Times (0219): at set times of the week the TV plays another loop. The feed carries the times and every loop they
 *    name; the TV picks the loop by its own clock — India time, set from the server's `at` in each answer, so a TV with a
 *    wrong clock still changes on time — and changes on the minute even with no internet. The files of every scheduled
 *    loop are downloaded beforehand. A change of loop starts the new one from its first step.
 *  • Music (0229): a TV with a music loop plays it under its pictures (useMusic.ts) — or, with no pictures, shows what is
 *    playing (NowPlaying.tsx). The songs are kept on the TV with the pictures. The Remote's presses reach it over a private
 *    Realtime line (joined lazily, only when the feed names one) and, line or no line, in every feed answer; while a line
 *    is wanted but not joined the feed is asked every 10 s instead of 30.
 *  • A wrong or rotated key, a closed property or the add-on off: "This screen was switched off".
 *  • A tap (or any key — a TV remote's OK): full screen, and the browser's sound is unlocked. The sound button shows for a
 *    few seconds after a tap (videos start muted unless the TV is set to play video sound — browsers allow no sound before
 *    a tap). The screen is kept awake (Wake Lock), the pointer hides, and twelve hours on the page reloads itself for a new
 *    build — only once this app answers, so a TV never reloads into an error page, and never while music is playing.
 */

const CACHE = "df-signage-v1";
const XFADE = 700;

type Slide = { n: number; item: FeedItem; url: string };
type Answer = { kind: "feed"; feed: SignFeed } | { kind: "same"; at: string; remote?: RemoteState } | { kind: "gone" } | { kind: "down" };

const shared = { directOffUntil: 0 };
async function askFeed(k: string, have: string | null): Promise<Answer> {
  if (!KEY_RE.test(k)) return { kind: "gone" };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const read = (f: SignFeed | FeedSame | null): Answer => (!f ? { kind: "gone" } : "same" in f && f.same ? { kind: "same", at: f.at, remote: f.remote } : { kind: "feed", feed: f as SignFeed });
  if (url && key && Date.now() >= shared.directOffUntil) {
    try {
      const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/signage_feed`, {
        method: "POST", cache: "no-store",
        headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ p_key: k, p_have: have }),
      });
      if (res.ok) return read(await res.json());
    } catch { /* the route below */ }
    shared.directOffUntil = Date.now() + DIRECT_REST_MS;
  }
  try {
    const res = await fetch(`/api/screen/tv/${encodeURIComponent(k)}${have ? `?have=${have}` : ""}`, { cache: "no-store" });
    if (res.status === 404) return { kind: "gone" };
    if (!res.ok) return { kind: "down" };
    return read(await res.json());
  } catch { return { kind: "down" }; }
}

async function openCache(): Promise<Cache | null> {
  try { return typeof caches !== "undefined" ? await caches.open(CACHE) : null; } catch { return null; }
}

/** The same Remote state, so a feed answer that changes nothing changes nothing on the screen. */
const sameRemote = (a: RemoteState | null, b: RemoteState | null) =>
  a === b || (!!a && !!b && a.seq === b.seq && a.playing === b.playing && a.volume === b.volume && (a.cmd?.seq ?? null) === (b.cmd?.seq ?? null));
/** A Broadcast payload, checked: the Remote's state or nothing. */
const asRemote = (p: Record<string, unknown>): RemoteState | null =>
  typeof p.seq === "number" && typeof p.playing === "boolean" && typeof p.volume === "number" ? (p as unknown as RemoteState) : null;

export function SignagePlayer({ k, initial, storage }: { k: string; initial: SignFeed; storage: string }) {
  const [feed, setFeed] = useState<SignFeed>(initial);
  const [gone, setGone] = useState(false);
  const feedRef = useRef(feed); feedRef.current = feed;
  const urlOf = useCallback((path: string) => mediaUrl(storage, path), [storage]);
  // the server's clock minus this TV's, from each answer's `at` — the times are kept by the server's clock
  const skew = useRef(0);
  const setSkew = useCallback((at: string | undefined) => { const t = at ? Date.parse(at) : NaN; if (Number.isFinite(t)) skew.current = t - Date.now(); }, []);
  const serverNow = useCallback(() => Date.now() + skew.current, []);
  useEffect(() => { setSkew(initial.at); }, [initial.at, setSkew]);
  // the minute it is (server time); a change of minute is when a time can start or end
  // the first render starts from the feed's own time, the same on the server and on the TV (no hydration mismatch)
  const [minute, setMinute] = useState(() => Math.floor((Date.parse(initial.at) || 0) / 60000));
  useEffect(() => {
    const tick = () => setMinute((m) => { const n = Math.floor((Date.now() + skew.current) / 60000); return n === m ? m : n; });
    tick(); const t = setInterval(tick, 5000); return () => clearInterval(t);
  }, []);
  /** What plays now: a time's loop inside it, the TV's own outside. */
  const cur = useMemo(() => loopAt(feed, minute * 60000), [feed, minute]);
  const curRef = useRef(cur); curRef.current = cur;

  // ── sound: what the Remote says, whether its line is joined, and whether a video may have sound ─────────────────
  const [remote, setRemote] = useState<RemoteState | null>(initial.remote ?? null);
  const [pulse, setPulse] = useState(0);                                // rises on every feed answer: an idle engine tries again
  const [lineOn, setLineOn] = useState(false);
  const rtTopic = feed.rt && TOPIC_RE.test(feed.rt.topic) ? feed.rt.topic : null;
  const rtPrivate = feed.rt?.private ?? true;
  const lineWanted = useRef(false); lineWanted.current = !!rtTopic;
  const lineJoined = useRef(false);
  const kickRef = useRef<() => void>(() => {});                          // ask the feed now (a 'feed' event, a (re)join)
  const holdReload = useRef(false);                                      // sound is live: no self-reload
  const [override, setOverride] = useState<boolean | null>(null);        // the on-TV sound button: this TV's own choice
  const soundOn = override ?? !!feed.screen.video_sound;

  // ── slides (the loop's state is read by the music's ducking, so it is declared here) ────────────────────────────
  const [slides, setSlides] = useState<Slide[]>([]);
  const slidesRef = useRef(slides); slidesRef.current = slides;
  const [ended, setEnded] = useState(false);
  const endedRef = useRef(ended); endedRef.current = ended;

  // ── files on the TV ───────────────────────────────────────────────────────────────────────────────────────────
  const [kept, setKept] = useState<Set<string>>(new Set());          // urls playable now (kept, or streamed when there is no cache or no room)
  const cacheRef = useRef<Cache | null | undefined>(undefined);
  const cannotKeep = useRef(new Set<string>());                      // files the device refused to keep: they play from their address
  const inflight = useRef(new Map<string, Promise<boolean>>());      // a file being fetched (two runs never fetch it twice)
  const items = cur.items;
  const music = feed.music ?? null;
  const tracks = useMemo(() => music?.items ?? [], [music]);
  /** Every picture and video the TV may play — its own loop and each scheduled one — so a change of loop needs no internet. */
  const allItems = useMemo(() => [...feed.items, ...(feed.loops ?? []).flatMap((l) => l.items)], [feed]);
  const wanted = useMemo(() => [...new Set([...allItems, ...tracks].map((i) => urlOf(i.path)))], [allItems, tracks, urlOf]);
  const posRef = useRef(0);

  // the one-shot picture commands of the Remote (skip, show) are applied by the loop below
  const pictureRef = useRef<(cmd: RemoteCmd) => void>(() => {});
  const onPicture = useCallback((cmd: RemoteCmd) => pictureRef.current(cmd), []);
  const lastKind = slides[slides.length - 1]?.item.kind;
  const sound = useMusic({ k, music, remote, serverNow, urlOf, cacheRef, kept, duck: soundOn && !ended && lastKind === "video", line: lineOn, pulse, onPicture });
  holdReload.current = sound.hot;
  const songNow = useRef<string | null>(null); songNow.current = sound.currentId.current;

  // ── the feed, every 30 s (10 s while a wanted line is not joined) ─────────────────────────────────────────────
  useEffect(() => {
    const born = Date.now(); let alive = true, timer: ReturnType<typeof setTimeout>, kick: ReturnType<typeof setTimeout> | undefined, asked = 0;
    let busy = false, again = false;
    const delay = () => (lineWanted.current && !lineJoined.current ? SIGN_POLL_FAST_MS : SIGN_POLL_MS);
    const turn = async () => {
      if (!alive) return;
      if (busy) { again = true; return; }
      busy = true;
      try {
        if (!holdReload.current && Date.now() - born > RELOAD_MS && Date.now() - asked > DIRECT_REST_MS) {
          asked = Date.now();
          try { const r = await fetch(`/api/screen/tv/${encodeURIComponent(k)}`, { cache: "no-store" }); if (r.ok && alive) { location.reload(); return; } } catch { /* stay */ }
        }
        const a = await askFeed(k, feedRef.current.version);
        if (!alive) return;
        if (a.kind === "feed") { setGone(false); setSkew(a.feed.at); setFeed(a.feed); setRemote((o) => (sameRemote(o, a.feed.remote ?? null) ? o : a.feed.remote ?? null)); }
        else if (a.kind === "same") { setGone(false); setSkew(a.at); const r = a.remote; if (r) setRemote((o) => (sameRemote(o, r) ? o : r)); }
        else if (a.kind === "gone") setGone(true);
        setPulse((n) => n + 1);
      } finally {
        busy = false;
        if (alive) { clearTimeout(timer); timer = setTimeout(() => void turn(), again ? 0 : delay()); }
        again = false;
      }
    };
    kickRef.current = () => { clearTimeout(kick); kick = setTimeout(() => { if (alive) { clearTimeout(timer); void turn(); } }, 300); };
    timer = setTimeout(() => void turn(), delay());
    return () => { alive = false; clearTimeout(timer); clearTimeout(kick); kickRef.current = () => {}; };
  }, [k, setSkew]);

  // ── the line: a private Realtime channel, only when the feed names one ────────────────────────────────────────
  useEffect(() => {
    if (!rtTopic) { lineJoined.current = false; return; }
    let dead = false, leave: (() => void) | null = null;
    void (async () => {
      try {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!url || !anon) return;
        const { createClient } = await import("@supabase/supabase-js");
        if (dead) return;
        const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
        leave = joinLine(client, rtTopic, rtPrivate, {
          remote: (p) => { const r = asRemote(p); if (r) setRemote((o) => (sameRemote(o, r) ? o : r)); },
          feed: () => kickRef.current(),
        }, (joined) => { if (dead) return; lineJoined.current = joined; setLineOn(joined); if (joined) kickRef.current(); });
      } catch { /* no line: the feed's 10 s poll covers it */ }
    })();
    return () => { dead = true; lineJoined.current = false; setLineOn(false); leave?.(); };
  }, [rtTopic, rtPrivate]);

  // every ten minutes: are the files still here? (a browser short of space, or anything else, may clear them — they come back)
  const [recheck, setRecheck] = useState(0);
  useEffect(() => { const t = setInterval(() => setRecheck((n) => n + 1), 10 * 60 * 1000); return () => clearInterval(t); }, []);

  useEffect(() => {
    let alive = true, retry: ReturnType<typeof setTimeout> | undefined;
    /** Fetch one file and keep it. true: it is playable now (kept, or — the device has no room — from its address). */
    const keep = (c: Cache, u: string): Promise<boolean> => {
      const going = inflight.current.get(u); if (going) return going;
      const p = (async () => {
        let res: Response;
        try { res = await fetch(u, { mode: "cors", cache: "no-store" }); if (!res.ok) return false; } catch { return false; }
        try { await c.put(u, res); } catch (e) {
          // a line that dropped mid-file is worth another try; anything else (QuotaExceededError — no room) is not: the file is
          // never fetched again to keep, it plays from its address (it used to be pulled again every minute, for ever)
          const name = (e as { name?: string } | null)?.name;
          if (name === "TypeError" || name === "NetworkError" || name === "AbortError") return false;
          cannotKeep.current.add(u);
        }
        return true;
      })().finally(() => inflight.current.delete(u));
      inflight.current.set(u, p);
      return p;
    };
    const run = async () => {
      if (cacheRef.current === undefined) {
        cacheRef.current = await openCache();
        try { await navigator.storage?.persist?.(); } catch { /* not offered */ }
      }
      const c = cacheRef.current;
      if (!c) { if (alive) setKept(new Set(wanted)); return; }                // no Cache Storage: stream each file
      // what is already here; then the rest, from the step about to play
      const have = new Set<string>();
      for (const u of wanted) {
        if (cannotKeep.current.has(u)) { have.add(u); continue; }
        try { if (await c.match(u)) have.add(u); } catch { /* treat as missing */ }
      }
      if (alive) setKept(new Set(have));
      let missed = false;
      const song = songNow.current ? tracks.find((t) => t.id === songNow.current) : undefined;
      const step = items.length ? [items[((posRef.current % items.length) + items.length) % items.length]] : [];
      // the step about to play, then the song about to play, then the rest of the loop playing, then everything else
      for (const it of [...step, ...(song ? [song] : []), ...downloadOrder(items, posRef.current), ...allItems, ...tracks]) {
        const u = urlOf(it.path);
        if (!alive) return;
        if (have.has(u)) continue;
        if (await keep(c, u)) {
          have.add(u);
          if (alive) setKept((s) => new Set(s).add(u));
        } else missed = true;
      }
      // let go of files this TV no longer plays
      try { for (const r of staleKept((await c.keys()).map((q) => q.url), wanted)) await c.delete(r); } catch { /* next time */ }
      if (missed && alive) retry = setTimeout(() => void run(), 60000);    // offline or a slow line: try again in a minute
    };
    void run();
    return () => { alive = false; if (retry) clearTimeout(retry); };
  }, [wanted, items, allItems, tracks, urlOf, recheck]);

  // object URLs for kept files, made when a step starts and let go when it is gone (the songs have their own, in useMusic)
  const objectUrls = useRef(new Map<string, string>());
  const sourceFor = useCallback(async (it: { path: string }): Promise<string> => {
    const u = urlOf(it.path); const c = cacheRef.current;
    if (!c) return u;
    const made = objectUrls.current.get(u); if (made) return made;
    try { const r = await c.match(u); if (r) { const o = URL.createObjectURL(await r.blob()); objectUrls.current.set(u, o); return o; } } catch { /* stream it */ }
    return u;
  }, [urlOf]);
  const letGo = useCallback((keepUrls: string[]) => {
    for (const [u, o] of objectUrls.current) if (!keepUrls.includes(u)) { URL.revokeObjectURL(o); objectUrls.current.delete(u); }
  }, []);
  useEffect(() => () => { for (const o of objectUrls.current.values()) URL.revokeObjectURL(o); }, []);

  // ── the loop ──────────────────────────────────────────────────────────────────────────────────────────────────
  const advanceRef = useRef<(fromSlide: number) => void>(() => {});
  const counter = useRef(0);
  const keptRef = useRef(kept); keptRef.current = kept;
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const playlistId = cur.playlist?.id ?? null;
  const loopOn = cur.playlist?.loop ?? true;
  const transition: Transition = cur.playlist?.transition ?? "fade";
  const fit: Fit = cur.playlist?.fit ?? "cover";

  /** Show step `i` (or the first playable one after it). */
  const show = useCallback(async (from: number, wrapIfNeeded: boolean) => {
    clearTimeout(hold.current);
    const list = curRef.current.items; const n = list.length;
    if (!n) { setSlides([]); return; }
    const loop = curRef.current.playlist?.loop ?? true;
    // find the first kept step at or after `from` (round once when looping)
    let i = from, tries = 0;
    while (tries < n) {
      if (i < 0 || i >= n) { if (!loop && !wrapIfNeeded) { setEnded(true); return; } i = ((i % n) + n) % n; }
      if (keptRef.current.has(urlOf(list[i].path))) break;
      i++; tries++;
    }
    if (tries >= n) { setSlides([]); hold.current = setTimeout(() => void show(from, wrapIfNeeded), 2000); return; }   // nothing kept yet
    const it = list[i]; posRef.current = i;
    const src = await sourceFor(it);
    const nextI = nextIndex(i, n, loop);
    const nextUrl = nextI >= 0 ? urlOf(list[nextI].path) : null;
    letGo([urlOf(it.path), ...(nextUrl ? [nextUrl] : [])].filter((u, j, a) => a.indexOf(u) === j).concat(slidesRef.current.map((s) => urlOf(s.item.path))));
    const sl: Slide = { n: ++counter.current, item: it, url: src };
    setEnded(false);
    setSlides((s) => [...s.slice(-1), sl]);
    // a picture moves on after its seconds; a video when it ends (onEnded) — for a video this timer only rescues a stalled
    // one. A loop of one step stays: a picture holds, a video repeats by itself (loop attribute), so no timer at all.
    if (!(n === 1 && loop)) hold.current = setTimeout(() => advanceRef.current(sl.n), holdMs(it));
  }, [sourceFor, letGo, urlOf]);

  const advance = useCallback((fromSlide: number) => {
    const cur = slidesRef.current[slidesRef.current.length - 1];
    if (!cur || cur.n !== fromSlide) return;                           // a later step already took over
    const list = curRef.current.items; const loop = curRef.current.playlist?.loop ?? true;
    const at = list.findIndex((x) => x.id === cur.item.id);
    const nx = nextIndex(at < 0 ? posRef.current : at, list.length, loop);
    if (nx < 0) { clearTimeout(hold.current); setEnded(true); return; }   // Play once: the last step stays on the screen
    void show(nx, false);
  }, [show]);
  advanceRef.current = advance;

  // The Remote's Skip and Show now. Skip: the next step now. Show: that picture or video now (from any loop this TV has),
  // then the loop carries on from where it was. `show` names a media id; a feed item that carries one (`media_id`) is matched
  // by it, one that does not cannot be shown (the feed's `id` is the loop's own step).
  pictureRef.current = (cmd) => {
    if (cmd.op === "skip") { const last = slidesRef.current[slidesRef.current.length - 1]; if (last) advanceRef.current(last.n); return; }
    if (cmd.op !== "show" || !cmd.item) return;
    const idOf = (x: FeedItem) => (x as FeedItem & { media_id?: string }).media_id;
    const inLoop = curRef.current.items.findIndex((x) => idOf(x) === cmd.item);
    if (inLoop >= 0) { void show(inLoop, true); return; }
    const it = allItems.find((x) => idOf(x) === cmd.item);
    if (!it) return;
    void (async () => {
      clearTimeout(hold.current);
      const src = await sourceFor(it);                                 // streams from its address when the TV has not kept it
      const sl: Slide = { n: ++counter.current, item: it, url: src };
      setEnded(false);
      setSlides((s) => [...s.slice(-1), sl]);
      hold.current = setTimeout(() => advanceRef.current(sl.n), holdMs(it));   // then on from the step it interrupted (advance reads posRef)
    })();
  };

  // a new loop (or a changed one, or a time starting or ending) starts from its first step; the first file arriving starts the show
  const startedFor = useRef<string | null>(null);
  useEffect(() => {
    const sig = `${playlistId}|${feed.version}`;
    if (startedFor.current === sig) return;
    if (!items.length) { startedFor.current = sig; clearTimeout(hold.current); setSlides([]); setEnded(false); return; }
    if (!items.some((it) => kept.has(urlOf(it.path)))) return;          // wait for the first file
    const samePlaylist = startedFor.current?.split("|")[0] === String(playlistId) && slidesRef.current.length > 0 && !endedRef.current;
    startedFor.current = sig;
    if (samePlaylist) return;   // the same loop, edited, still playing: carry on, the next step reads the new list (a finished Play once starts again)
    void show(0, true);
  }, [playlistId, feed.version, items, kept, urlOf, show]);
  useEffect(() => () => clearTimeout(hold.current), []);

  // drop the outgoing slide once the incoming one has finished coming in
  useEffect(() => {
    if (slides.length < 2) return;
    const t = setTimeout(() => setSlides((s) => s.slice(-1)), transition === "none" ? 0 : XFADE + 50);
    return () => clearTimeout(t);
  }, [slides, transition]);

  // the Remote's volume reaches the videos too (the music has its own, in useMusic)
  const remoteVolume = remote?.volume;
  useEffect(() => {
    const g = remoteVolume == null ? 1 : volumeToGain(remoteVolume);
    document.querySelectorAll<HTMLVideoElement>("video[data-signage-video]").forEach((v) => { try { v.volume = g; } catch { /* a device with a fixed volume */ } });
  }, [remoteVolume, slides]);

  // ── the TV itself: awake, full screen on a tap, no pointer, sound on request ──────────────────────────────────────
  const [chrome, setChrome] = useState(true);                          // the hint and the sound button
  const chromeT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flash = useCallback(() => { setChrome(true); clearTimeout(chromeT.current); chromeT.current = setTimeout(() => setChrome(false), 5000); }, []);
  const unlock = sound.unlock;
  useEffect(() => {
    try { const v = localStorage.getItem(`df-tv-sound-${k}`); setOverride(v === "on" ? true : v === "off" ? false : null); } catch { /* private mode */ }
    flash();
    let lock: { release: () => Promise<void> } | null = null;
    const wake = async () => { try { lock = await (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen") ?? null; } catch { /* not allowed */ } };
    void wake();
    const vis = () => { if (document.visibilityState === "visible") void wake(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); clearTimeout(chromeT.current); void lock?.release().catch(() => null); };
  }, [k, flash]);
  // a TV remote's OK (or any key) is a tap: it unlocks the browser's sound
  useEffect(() => {
    const key = () => { unlock(); flash(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [unlock, flash]);
  const tapped = () => {
    flash(); unlock();
    const d = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (!document.fullscreenElement) { try { void (d.requestFullscreen?.() ?? d.webkitRequestFullscreen?.()); } catch { /* not allowed here */ } }
  };
  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation(); flash(); unlock();
    const v = !soundOn; setOverride(v);
    try { localStorage.setItem(`df-tv-sound-${k}`, v ? "on" : "off"); } catch { /* private mode */ }
  };

  // ── drawing ───────────────────────────────────────────────────────────────────────────────────────────────────
  const turn = turnFor(feed.screen.orientation);
  const frame: React.CSSProperties = turn
    ? { position: "absolute", top: "50%", left: "50%", width: "100vh", height: "100vw", transform: `translate(-50%, -50%) rotate(${turn}deg)` }
    : { position: "absolute", inset: 0 };
  const readyCount = items.filter((it) => kept.has(urlOf(it.path))).length;
  const hasVideo = items.some((i) => i.kind === "video");
  const single = items.length === 1 && loopOn;
  const blocked = sound.state === "blocked" && !gone;
  const titleOf = (id: string | null) => { const t = id ? tracks.find((x) => x.id === id) : undefined; return t ? songTitle(t.name) : null; };
  // a TV with music and nothing to show (no loop, an empty one, or its files not here yet) shows what is playing instead of a note
  const nowPlaying = !!music && !slides.length;

  return (
    <div data-signage-tv data-ended={ended ? "" : undefined} data-signage-loop={playlistId ?? ""}
      data-music-state={music ? sound.state : "idle"} data-music-track={music ? sound.trackId ?? "" : ""} data-music-volume={remote ? remote.volume : ""} data-line={lineOn ? "on" : "off"}
      className={chrome ? "fixed inset-0 bg-black overflow-hidden select-none" : "fixed inset-0 bg-black overflow-hidden select-none cursor-none"}
      onPointerDown={tapped} onPointerMove={() => { if (!chrome) flash(); }}>
      <style>{`@keyframes sgFade{from{opacity:0}to{opacity:1}}@keyframes sgSlide{from{transform:translateX(100%)}to{transform:translateX(0)}}`}</style>
      <div style={frame} className="overflow-hidden">
        {gone ? <Note title="This screen was switched off" body="Open the new link from Settings → TV signage." logo={feed.logo} name={feed.name} />
          : nowPlaying ? <NowPlaying logo={feed.logo} name={feed.name} title={titleOf(sound.trackId)} next={titleOf(sound.nextId)} state={sound.state} posRef={sound.posRef} />
          : !cur.playlist ? <Note title="No loop picked for this TV" body="Choose one in Settings → TV signage." logo={feed.logo} name={feed.name} />
          : !items.length ? <Note title="This loop is empty" body="Add pictures or videos in Settings → TV signage." logo={feed.logo} name={feed.name} />
          : !slides.length ? <Note title="Getting ready…" body={`${readyCount} of ${items.length} on this TV`} logo={feed.logo} name={feed.name} />
          : slides.map((s, i) => {
            const incoming = i === slides.length - 1 && slides.length > 1;
            const anim = incoming && transition !== "none" ? `${transition === "slide" ? "sgSlide" : "sgFade"} ${XFADE}ms ease-out both` : undefined;
            return (
              <div key={s.n} data-signage-slide={s.item.kind} className="absolute inset-0" style={{ animation: anim, zIndex: i }}>
                {s.item.kind === "image"
                  ? <img src={s.url} alt="" draggable={false} className="h-full w-full" style={{ objectFit: fit }} />
                  : <video src={s.url} data-signage-video className="h-full w-full" style={{ objectFit: fit }} autoPlay playsInline muted={!soundOn} loop={single}
                      /* sound may be refused until someone taps (a reload with sound on): play muted rather than freeze on the first frame */
                      onLoadedData={(e) => { const v = e.currentTarget; void v.play().catch(() => { v.muted = true; void v.play().catch(() => null); }); }}
                      onEnded={() => advance(s.n)} onError={() => advance(s.n)} />}
              </div>
            );
          })}
      </div>
      {hasVideo && !gone && (
        <button type="button" aria-label={soundOn ? "Sound off" : "Sound on"} onPointerDown={(e) => e.stopPropagation()} onClick={toggleSound}
          className="absolute bottom-6 right-6 z-10 grid h-14 w-14 place-items-center rounded-full bg-black/55 text-white transition-opacity duration-500"
          style={{ opacity: chrome ? 1 : 0, pointerEvents: chrome ? "auto" : "none" }}>
          {soundOn ? <Volume2 size={26} aria-hidden /> : <VolumeX size={26} aria-hidden />}
        </button>
      )}
      <div aria-hidden className="pointer-events-none absolute bottom-6 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/55 px-5 py-2.5 text-[15px] font-semibold text-white transition-opacity duration-700"
        style={{ opacity: chrome && !gone && !blocked ? 1 : 0 }} data-signage-hint>Tap once for full screen</div>
      {blocked && (
        // lasting: the browser plays no sound until someone taps; this stays until they do (a tap anywhere, or a key)
        <div role="status" data-sound-blocked className="pointer-events-none absolute bottom-[6vh] left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-[3vw] py-[1.6vh] text-[clamp(20px,2.8vw,48px)] font-extrabold text-black shadow-2xl">
          Tap once to start the music
        </div>
      )}
    </div>
  );
}

function Note({ title, body, logo, name }: { title: string; body: string; logo: string | null; name: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center p-10 text-center text-white">
      <div className="max-w-[80%]">
        {logo ? <img src={logo} alt="" className="mx-auto mb-8 max-h-[22vh] max-w-[40vw] object-contain" /> : <div className="mb-8 text-[clamp(28px,4vw,64px)] font-extrabold">{name}</div>}
        <div className="text-[clamp(22px,2.6vw,44px)] font-bold" data-signage-note>{title}</div>
        <div className="mt-3 text-[clamp(16px,1.6vw,28px)] text-white/70">{body}</div>
      </div>
    </div>
  );
}
