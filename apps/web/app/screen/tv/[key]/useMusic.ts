"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { DIRECT_REST_MS } from "@/lib/screenFeed";
import { hashSeed, musicOrder, nextTrack, prevTrack, freshCmd, volumeToGain, fadeGain, type FeedMusic, type FeedTrack, type RemoteState, type RemoteCmd, type NowPlaying, type NowState } from "@/lib/signage";

/**
 * The signage TV's music engine (0229). One <audio> element, made after mount (nothing about it exists on the server, so the
 * first paint equals the server's). It plays the TV's music loop under its pictures, and does what the Remote says:
 *
 *  • Order: as listed, or shuffled by a seed kept in localStorage (the same run after a reload). Repeat all / one / Play once
 *    (`off`: after the last song the state is `ended`). A song that cannot play is skipped, one pass through the list at most,
 *    then the state is `idle` until the next feed answer tries again.
 *  • Remote: `playing` and `volume` are applied once at load and then only when `seq` rises; a one-shot command applies once
 *    (`freshCmd` — newer than the last applied and under a minute old by the server's clock). The last applied seq, the seed
 *    and the song with its position (every 5 s) are kept in localStorage `df-tv-music-<key>`, so a reload goes on with the
 *    same song at the same point.
 *  • A browser may refuse sound before a tap: play() rejected with NotAllowedError is state `blocked` until `unlock()`.
 *  • While a video with sound is on the screen the music fades out (400 ms) and pauses (`video`), and fades back in after.
 *  • Songs come from the player's kept files (Cache Storage); this engine has its own object-URL map, so the picture
 *    pipeline's `letGo` can never revoke a playing song. A song that is not kept yet is waited for, never streamed twice.
 *  • It tells the database what it is doing (`signage_now`, debounced 400 ms; on a change of state, song or position, and
 *    every 30 s while playing) — direct to the database's API, the app's route when that fails. It never throws.
 */

export type MusicState = "idle" | "waiting" | "blocked" | "playing" | "paused" | "video" | "ended";
export type MusicView = {
  state: MusicState;
  trackId: string | null;       // the song on (media id)
  nextId: string | null;        // the one after it
  volume: number | null;        // the remote's volume, once known
  hot: boolean;                 // sound is unlocked and set to play: the TV must not reload itself
  volFixed: boolean;            // the device's volume cannot be set from the page
};
type Args = {
  k: string;
  music: FeedMusic | null;
  remote: RemoteState | null;
  serverNow: () => number;
  urlOf: (path: string) => string;
  cacheRef: MutableRefObject<Cache | null | undefined>;
  kept: Set<string>;
  duck: boolean;                // a video with sound is on the screen
  line: boolean;                // the Realtime line is joined (told to the Remote)
  pulse: number;                // rises on every feed answer: an idle engine tries again
  onPicture: (cmd: RemoteCmd) => void;   // skip / show: the picture loop's
};
type Saved = { seq?: number; seed?: number; mid?: string; id?: string; t?: number };
type Api = { reconcile: () => void; sig: () => void; remote: (r: RemoteState | null) => void; duck: (d: boolean) => void; unlock: () => void; retry: () => void; report: () => void };

const INITIAL: MusicView = { state: "idle", trackId: null, nextId: null, volume: null, hot: false, volFixed: false };
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const r1 = (n: number) => Math.round(n * 10) / 10;

export function useMusic(a: Args) {
  const A = useRef(a); A.current = a;
  const [view, setView] = useState<MusicView>(INITIAL);
  const api = useRef<Api | null>(null);
  const posRef = useRef<{ pos: number; dur: number | null }>({ pos: 0, dur: null });
  const currentId = useRef<string | null>(null);
  const sig = useMemo(() => (a.music ? [a.music.id, a.music.shuffle ? 1 : 0, a.music.repeat, a.music.items.map((i) => i.id).join(",")].join("|") : ""), [a.music]);

  // ── the engine: built once, after mount ─────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const key = `df-tv-music-${A.current.k}`;
    const au = new Audio(); au.preload = "auto";
    let alive = true;
    let tracks: FeedTrack[] = []; let order: number[] = []; let pos = 0;
    let state: MusicState = "idle"; let want = true; let volume = 70; let ducked = false; let unlocked = false; let volFixed = false;
    let failures = 0; let loadedId: string | null = null; let token = 0; let resumeAt = 0;
    let stateSeq: number | null = null; let volKnown = false;
    let seed = 0; let saved: Saved = {}; let started = false;
    let lastSeq = -1;
    let rampT: ReturnType<typeof setInterval> | undefined; let ramping = false;
    let reportT: ReturnType<typeof setTimeout> | undefined; let directOff = 0;
    const urls = new Map<string, string>();

    try { saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Saved; } catch { saved = {}; }
    if (typeof saved.seq === "number") lastSeq = saved.seq;
    seed = typeof saved.seed === "number" ? saved.seed >>> 0 : hashSeed(`${A.current.k}:${Date.now()}`);

    const cur = () => tracks[order[pos]] as FeedTrack | undefined;
    const publish = () => {
      const t = cur(); const np = nextTrack(pos, tracks.length, A.current.music?.repeat ?? "all", false);
      const nx = np >= 0 ? tracks[order[np]] : undefined;
      currentId.current = t?.id ?? null;
      const next: MusicView = { state, trackId: t?.id ?? null, nextId: nx?.id ?? null, volume: volKnown ? volume : null,
        hot: (unlocked || state === "playing") && want && tracks.length > 0, volFixed };
      setView((v) => (v.state === next.state && v.trackId === next.trackId && v.nextId === next.nextId && v.volume === next.volume && v.hot === next.hot && v.volFixed === next.volFixed ? v : next));
    };
    const save = () => {
      try { const t = cur(); localStorage.setItem(key, JSON.stringify({ seq: lastSeq, seed, mid: A.current.music?.id, id: t?.id, t: Math.floor(au.currentTime || 0) } satisfies Saved)); } catch { /* private mode */ }
    };

    // ── telling the database ──
    const post = async (now: NowPlaying) => {
      try {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (url && anon && Date.now() >= directOff) {
          try {
            const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/signage_now`, {
              method: "POST", cache: "no-store",
              headers: { apikey: anon, authorization: `Bearer ${anon}`, "content-type": "application/json" },
              body: JSON.stringify({ p_key: A.current.k, p_now: now }),
            });
            if (res.ok) return;
          } catch { /* the route below */ }
          directOff = Date.now() + DIRECT_REST_MS;
        }
        await fetch(`/api/screen/tv/${encodeURIComponent(A.current.k)}`, { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ now }) });
      } catch { /* a report that does not arrive is not worth a message */ }
    };
    const sendReport = () => {
      if (!alive || !tracks.length) return;
      const st: NowState = state === "waiting" ? "idle" : state;
      const dur = Number.isFinite(au.duration) ? r1(au.duration) : null;
      void post({ state: st, item: cur()?.id ?? null, pos: r1(au.currentTime || 0), dur, vol_fixed: volFixed, line: A.current.line });
    };
    const report = () => { clearTimeout(reportT); reportT = setTimeout(sendReport, 400); };
    const setS = (n: MusicState) => { if (state === n) return; state = n; publish(); report(); };

    // ── volume and fades ──
    const applyVolume = () => {
      if (ramping) return;
      const g = volumeToGain(volume);
      try { au.volume = g; if (Math.abs(au.volume - g) > 0.01) volFixed = true; } catch { volFixed = true; }
    };
    const ramp = (to: number, ms: number, done?: () => void) => {
      clearInterval(rampT);
      const from = au.volume; const t0 = Date.now(); ramping = true;
      rampT = setInterval(() => {
        const t = (Date.now() - t0) / ms;
        try { au.volume = clamp01(from + (to - from) * fadeGain(t, "in")); } catch { /* fixed volume */ }
        if (t >= 1) { clearInterval(rampT); ramping = false; done?.(); }
      }, 40);
    };

    // ── what plays ──
    const playable = (t: FeedTrack | undefined) => !!t && A.current.kept.has(A.current.urlOf(t.path));
    const sourceFor = async (url: string): Promise<string> => {
      const c = A.current.cacheRef.current;
      if (!c) return url;
      const made = urls.get(url); if (made) return made;
      try { const r = await c.match(url); if (r) { const o = URL.createObjectURL(await r.blob()); urls.set(url, o); return o; } } catch { /* stream it */ }
      return url;
    };
    const fail = () => {
      failures++;
      if (failures >= Math.max(1, tracks.length)) { loadedId = null; au.removeAttribute("src"); setS("idle"); return; }   // one pass; the next feed answer tries again
      pos = nextTrack(pos, tracks.length, "all", true); loadedId = null; resumeAt = 0; publish(); reconcile();
    };
    const play = (fadeIn: boolean) => {
      if (fadeIn) { try { au.volume = 0; } catch { /* fixed volume */ } }
      let p: Promise<void> | undefined;
      try { p = au.play(); } catch { p = undefined; }
      void p?.then(() => { if (fadeIn) ramp(volumeToGain(volume), 400, applyVolume); }).catch((e: unknown) => {
        const name = (e as { name?: string } | null)?.name;
        if (name === "NotAllowedError") setS("blocked");
        else if (name !== "AbortError") fail();
      });
    };
    const loadCurrent = async () => {
      const t = cur(); if (!t) return;
      const my = ++token; const url = A.current.urlOf(t.path);
      const src = await sourceFor(url);
      if (!alive || my !== token) return;
      loadedId = t.id; au.src = src;
      for (const [u, o] of urls) if (u !== url) { URL.revokeObjectURL(o); urls.delete(u); }
      if (resumeAt > 0.5) { const at = resumeAt; au.addEventListener("loadedmetadata", () => { try { au.currentTime = at; } catch { /* not seekable yet */ } }, { once: true }); }
      resumeAt = 0; started = true; applyVolume(); publish(); report();
      play(false);
    };
    function reconcile() {
      if (!alive) return;
      if (!tracks.length) { au.pause(); setS("idle"); return; }
      if (ducked) {
        if (state !== "video") { setS("video"); if (!au.paused) ramp(0, 400, () => au.pause()); }
        return;
      }
      if (!want) { au.pause(); setS("paused"); return; }
      if (state === "ended") return;
      if (!playable(cur())) {
        let found = -1;
        for (let i = 1; i < tracks.length; i++) { const q = (pos + i) % tracks.length; if (playable(tracks[order[q]])) { found = q; break; } }
        if (found < 0) { au.pause(); setS("waiting"); return; }
        pos = found; loadedId = null; resumeAt = 0; publish();
      }
      if (loadedId !== cur()?.id) { void loadCurrent(); return; }
      if (au.paused) { if (state !== "video") applyVolume(); play(state === "video"); }
      else if (state === "video") { ramp(volumeToGain(volume), 400, applyVolume); setS("playing"); }
    }
    const select = (p: number) => { pos = p; loadedId = null; resumeAt = 0; failures = 0; if (state === "ended") state = "paused"; publish(); reconcile(); };

    // ── the tracks: a new music loop, or the same one edited ──
    const setTracks = () => {
      const m = A.current.music;
      const prev = loadedId ?? cur()?.id ?? null;
      tracks = m?.items ?? [];
      if (!m || !tracks.length) { loadedId = null; token++; au.pause(); au.removeAttribute("src"); order = []; pos = 0; setS("idle"); publish(); return; }
      let first: number | undefined;
      const keep = prev ? tracks.findIndex((t) => t.id === prev) : -1;
      if (keep >= 0) first = keep;
      else {
        loadedId = null;
        if (!started && saved.mid === m.id && saved.id) { const i = tracks.findIndex((t) => t.id === saved.id); if (i >= 0) { first = i; resumeAt = Math.max(0, Number(saved.t) || 0); } }
      }
      order = musicOrder(tracks.length, m.shuffle, seed, first);
      pos = first !== undefined ? Math.max(0, order.indexOf(first)) : 0;
      failures = 0; publish(); reconcile();
    };

    // ── the remote ──
    const run = (cmd: RemoteCmd) => {
      const n = tracks.length;
      if (cmd.op === "next" && n) select(nextTrack(pos, n, "all", true));
      else if (cmd.op === "prev" && n) { const p = prevTrack(pos, n, (au.currentTime || 0) * 1000); if (p === pos) { try { au.currentTime = 0; } catch { /* nothing loaded */ } if (state === "ended") select(p); else report(); } else select(p); }
      else if (cmd.op === "jump" && n) { const i = order.findIndex((o) => tracks[o].id === cmd.item); if (i >= 0) select(i); }
      else if (cmd.op === "seek" && n && cmd.value != null) { try { au.currentTime = Math.max(0, cmd.value); } catch { /* nothing loaded */ } report(); }
      else if (cmd.op === "skip" || cmd.op === "show") A.current.onPicture(cmd);
    };
    const applyRemote = (r: RemoteState | null) => {
      if (!r || !alive) return;
      if (stateSeq === null || r.seq > stateSeq) {
        const was = want, oldVol = volume;
        want = !!r.playing; volume = Math.min(100, Math.max(0, Math.round(Number(r.volume) || 0))); volKnown = true; stateSeq = r.seq;
        applyVolume();
        // a press of Play on a loop that has played out (Play once) starts it again; a change of volume alone does not
        if (want && state === "ended" && (!was || volume === oldVol)) { pos = 0; loadedId = null; state = "paused"; }
        publish(); reconcile();
      }
      if (freshCmd(r.cmd, lastSeq, A.current.serverNow()) && r.cmd) { lastSeq = r.cmd.seq; save(); run(r.cmd); }
    };

    // ── the element's own events ──
    au.addEventListener("playing", () => { failures = 0; unlocked = true; if (state !== "video" || !ducked) setS("playing"); });
    au.addEventListener("ended", () => {
      const np = nextTrack(pos, tracks.length, A.current.music?.repeat ?? "all", false);
      if (np < 0) { setS("ended"); save(); return; }
      if (np === pos) { try { au.currentTime = 0; } catch { /* reload below */ } play(false); report(); return; }
      select(np);
    });
    au.addEventListener("error", () => { if (au.getAttribute("src")) fail(); });
    au.addEventListener("timeupdate", () => { posRef.current = { pos: au.currentTime || 0, dur: Number.isFinite(au.duration) ? au.duration : null }; });
    au.addEventListener("seeked", () => report());
    const keeper = setInterval(() => { if (tracks.length && state === "playing") save(); }, 5000);
    const beat = setInterval(() => { if (state === "playing") report(); }, 30000);
    const leaving = () => save();
    window.addEventListener("pagehide", leaving);

    api.current = {
      reconcile, sig: setTracks, remote: applyRemote, report,
      duck: (d) => { if (d === ducked) return; ducked = d; reconcile(); },
      unlock: () => { unlocked = true; if (state === "blocked" || (au.paused && want && !ducked && au.getAttribute("src"))) reconcile(); else publish(); },
      retry: () => { if (state === "idle" && tracks.length) { failures = 0; reconcile(); } },
    };
    // the first state, in this effect's own turn: who is on the screen, what the Remote says (so a paused TV never starts
    // playing for a moment), then the songs
    ducked = A.current.duck; applyRemote(A.current.remote); setTracks();

    return () => {
      alive = false; api.current = null; save();
      clearInterval(keeper); clearInterval(beat); clearInterval(rampT); clearTimeout(reportT);
      window.removeEventListener("pagehide", leaving);
      au.pause(); au.removeAttribute("src");
      for (const o of urls.values()) URL.revokeObjectURL(o);
      urls.clear();
    };
  }, []);

  // ── the engine hears about changes ──────────────────────────────────────────────────────────────────────────────
  const first = useRef(true);
  useEffect(() => { if (first.current) return; api.current?.sig(); }, [sig]);
  useEffect(() => { if (first.current) return; api.current?.remote(a.remote); }, [a.remote]);
  useEffect(() => { if (first.current) return; api.current?.duck(a.duck); }, [a.duck]);
  useEffect(() => { if (first.current) return; api.current?.reconcile(); }, [a.kept]);
  useEffect(() => { if (first.current) return; api.current?.retry(); }, [a.pulse]);
  useEffect(() => { if (first.current) return; api.current?.report(); }, [a.line]);
  useEffect(() => { first.current = false; }, []);

  const unlock = useCallback(() => { api.current?.unlock(); }, []);
  return { ...view, unlock, posRef, currentId };
}
