"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Minus, Music, Pause, Play, Plus, Repeat, Shuffle, SkipBack, SkipForward, TriangleAlert, Volume2 } from "lucide-react";
import { Segmented, cn, useToast } from "@/components/ui";
import { getClient } from "@/lib/supabase/lazy";
import { joinLine } from "@/lib/signageLine";
import { TOPIC_RE, fmtLength, progressAt, songTitle, type MusicLoop, type NowPlaying, type NowState, type RemoteOp, type RepeatMode, type SignMedia, type SignScreen } from "@/lib/signage";
import { signageMusicMode, signageRemote, type RemoteAnswer } from "./actions";

/**
 * One TV's Remote (0229), in a Sheet on Settings → TV signage (owner and manager — the page already is). It reads the TV's state
 * with `signage_remote(id,'state')` straight from the browser (the same exception Chat has — the RPC checks the caller), listens
 * on the TV's private Realtime line while open, and sends each press the same way; the app's own action is the fallback when
 * the browser cannot reach the database. A press is shown at once and settled by `seq` (an answer or a broadcast with a lower
 * seq is ignored); an error rolls it back with a toast. The line only makes it fast: without it the panel asks every 8 s.
 * See docs/sections/signage.md.
 */
type Props = {
  screen: SignScreen; music: MusicLoop | null; media: Map<string, SignMedia>;
  /** Tell the page what the TV's state is now, so its card stays right without a reload. */
  onPatch: (patch: Partial<SignScreen>) => void;
  /** The music loop as the database saved it after Shuffle or Repeat changed. */
  onMusic: (m: MusicLoop) => void;
};

class Refused extends Error {}
const clean = (m: string) => m.replace(/^./, (c) => c.toUpperCase());
const clampVol = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
const seen = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", second: "2-digit" });
const STATE_TEXT: Record<NowState, string> = { playing: "Playing", paused: "Paused", blocked: "Waiting for a tap", ended: "Finished", video: "Playing a video", idle: "Nothing playing" };

const ctl = "grid place-items-center rounded-full active:scale-95 transition disabled:opacity-40";
const small = "h-11 w-11 shrink-0 rounded-xl grid place-items-center bg-[var(--color-fill-2)] text-[var(--color-label)] hover:bg-[var(--color-fill)] active:scale-95 transition disabled:opacity-40";

export function RemotePanel({ screen, music, media, onPatch, onMusic }: Props) {
  const toast = useToast();
  const id = screen.id;
  const [seq, setSeq] = useState(screen.seq ?? 0);
  const [playing, setPlaying] = useState(screen.playing ?? true);
  const [volume, setVolume] = useState(screen.volume ?? 70);
  const [now, setNow] = useState<NowPlaying | null>(screen.now ?? null);
  const [nowAt, setNowAt] = useState<number | null>(screen.now_at ? Date.parse(screen.now_at) || null : null);
  const [topic, setTopic] = useState(screen.topic ?? "");
  const [joined, setJoined] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState<number | null>(null);        // set after mount: the wall clock never touches the first render
  const [pendingItem, setPendingItem] = useState<string | null>(null);
  const [mode, setMode] = useState<{ shuffle: boolean; repeat: RepeatMode }>({ shuffle: music?.shuffle ?? false, repeat: music?.repeat ?? "all" });
  const [offset, setOffset] = useState(0);                       // the server's clock minus this device's

  // the latest of everything the handlers (which outlive a render) need
  const seqRef = useRef(seq); const playingRef = useRef(playing);
  const serverVol = useRef(volume); const volTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingVol = useRef<number | null>(null); const volBusy = useRef(0); const lastVolSend = useRef(0);
  const nowAtRef = useRef(nowAt); const offsetRef = useRef(0);
  const patchRef = useRef(onPatch); patchRef.current = onPatch;
  const toastRef = useRef(toast); toastRef.current = toast;
  const held = useCallback(() => volBusy.current > 0 || volTimer.current !== null || pendingVol.current !== null, []);

  /** A state from the database: ignored when older (a lower seq) than what is already shown. */
  const apply = useCallback((r: { seq: number; playing: boolean; volume: number }) => {
    if (!(r.seq >= seqRef.current)) return;
    seqRef.current = r.seq; setSeq(r.seq);
    playingRef.current = r.playing; setPlaying(r.playing);
    serverVol.current = r.volume; if (!held()) setVolume(r.volume);
    patchRef.current({ seq: r.seq, playing: r.playing, volume: r.volume });
  }, [held]);

  /** What the TV says it is doing — from the line, or inside an answer. */
  const applyNow = useCallback((n: Partial<NowPlaying> | null | undefined, atMs: number | null) => {
    if (!n || typeof n.state !== "string") return;
    const at = atMs ?? Date.now() + offsetRef.current;
    if (nowAtRef.current !== null && at < nowAtRef.current) return;   // an older report than the one shown
    const v: NowPlaying = {
      state: n.state, item: typeof n.item === "string" ? n.item : null, pos: typeof n.pos === "number" ? n.pos : 0,
      dur: typeof n.dur === "number" ? n.dur : null, vol_fixed: n.vol_fixed === true, line: n.line === true,
    };
    nowAtRef.current = at; setNow(v); setNowAt(at); setPendingItem(null);
    patchRef.current({ now: v, now_at: new Date(at).toISOString() });
  }, []);

  const applyAnswer = useCallback((r: RemoteAnswer) => {
    const off = Date.parse(r.at) - Date.now();
    if (Number.isFinite(off)) { offsetRef.current = off; setOffset(off); }
    apply(r);
    if (r.now) applyNow(r.now, r.now_at ? Date.parse(r.now_at) || null : null);
    if (r.topic) { setTopic(r.topic); patchRef.current({ topic: r.topic }); }
  }, [apply, applyNow]);

  /** One call: from the browser; the app's action when the browser could not reach the database at all. */
  const call = useCallback(async (op: RemoteOp, item?: string | null, value?: number | null): Promise<RemoteAnswer> => {
    try {
      const c = await getClient();
      const { data, error } = await c.rpc("signage_remote", { p_screen: id, p_op: op, p_item: item ?? null, p_value: value == null ? null : Math.round(value) });
      if (!error) return data as RemoteAnswer;
      if (error.code) throw new Refused(clean(error.message));   // the database answered, and said no
    } catch (e) { if (e instanceof Refused) throw e; }
    const r = await signageRemote(id, op, item, value);
    if ("error" in r) throw new Refused(r.error);
    return r.state;
  }, [id]);

  const refresh = useCallback(async () => {
    try { applyAnswer(await call("state")); } catch { /* the panel keeps what it has */ }
    setLoaded(true);
  }, [call, applyAnswer]);

  // on open: read the TV; tick once a second for the progress bar
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { setTick(Date.now()); const t = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(t); }, []);

  // the TV's line, while this panel is open
  useEffect(() => {
    if (!TOPIC_RE.test(topic)) return;
    let gone = false; let leave: (() => void) | null = null;
    void getClient().then((c) => {
      if (gone) return;
      leave = joinLine(c, topic, true, {
        remote: (p) => { if (typeof p.seq === "number" && typeof p.playing === "boolean" && typeof p.volume === "number") apply({ seq: p.seq, playing: p.playing, volume: p.volume }); },
        now: (p) => { const t = typeof p.at === "string" ? Date.parse(p.at) : NaN; applyNow(p as Partial<NowPlaying>, Number.isFinite(t) ? t : null); },
      }, setJoined);
    }).catch(() => null);
    return () => { gone = true; leave?.(); setJoined(false); };
  }, [topic, apply, applyNow]);

  // no line: ask every 8 s instead (a press still goes straight through)
  useEffect(() => {
    if (joined) return;
    const t = setInterval(() => void refresh(), 8000);
    return () => clearInterval(t);
  }, [joined, refresh]);

  useEffect(() => setMode({ shuffle: music?.shuffle ?? false, repeat: music?.repeat ?? "all" }), [music?.shuffle, music?.repeat]);

  /* ── presses ── */
  const press = async (op: RemoteOp, opts?: { item?: string }) => {
    const before = { playing: playingRef.current, item: pendingItem };
    if (op === "play" || op === "pause") { playingRef.current = op === "play"; setPlaying(op === "play"); }
    else if (op === "next" || op === "prev" || op === "jump") { playingRef.current = true; setPlaying(true); if (op === "jump" && opts?.item) setPendingItem(opts.item); }
    try { applyAnswer(await call(op, opts?.item ?? null, null)); }
    catch (e) {
      playingRef.current = before.playing; setPlaying(before.playing); setPendingItem(before.item);
      toastRef.current(e instanceof Error ? e.message : "The Remote could not reach the TV.", "err");
    }
  };

  /** The slider: shown at once, sent at most every 250 ms (the last value always goes). */
  const flushVol = useCallback(async () => {
    volTimer.current = null;
    const v = pendingVol.current; if (v === null) return;
    pendingVol.current = null; lastVolSend.current = Date.now(); volBusy.current++;
    try { const r = await call("volume", null, v); volBusy.current--; applyAnswer(r); }
    catch (e) {
      volBusy.current--; setVolume(serverVol.current);
      toastRef.current(e instanceof Error ? e.message : "The Remote could not reach the TV.", "err");
    }
  }, [call, applyAnswer]);
  const setVol = (v: number) => {
    const c = clampVol(v); setVolume(c); pendingVol.current = c;
    if (volTimer.current === null) volTimer.current = setTimeout(() => void flushVol(), Math.max(0, 250 - (Date.now() - lastVolSend.current)));
  };
  useEffect(() => () => { if (volTimer.current !== null) { clearTimeout(volTimer.current); void flushVol(); } }, [flushVol]);

  const changeMode = async (shuffle: boolean | null, repeat: RepeatMode | null) => {
    if (!music) return;
    const prev = mode;
    setMode({ shuffle: shuffle ?? prev.shuffle, repeat: repeat ?? prev.repeat });
    const r = await signageMusicMode(music.id, shuffle, repeat);
    if ("error" in r) { setMode(prev); toast(r.error, "err"); return; }
    onMusic(r.music);
  };

  /* ── what is shown ── */
  const hasMusic = !!music && music.items.length > 0;
  const serverNow = tick === null ? null : tick + offset;
  const pos = now && nowAt !== null && serverNow !== null ? progressAt(now, nowAt, serverNow) : now?.pos ?? 0;
  const dur = now?.dur && now.dur > 0 ? now.dur : null;
  const pct = dur ? Math.min(100, Math.max(0, (pos / dur) * 100)) : 0;
  const cur = pendingItem ?? now?.item ?? null;
  const curMedia = cur ? media.get(cur) : undefined;
  const title = curMedia ? (curMedia.kind === "audio" ? songTitle(curMedia.name) : curMedia.name) : now?.state === "playing" || now?.state === "paused" ? "Playing" : "Nothing playing yet";
  // a TV that is playing owes a report when its song ends; one that is paused or waiting says nothing for a long while
  const age = nowAt !== null && serverNow !== null ? serverNow - nowAt : null;
  const limit = now?.state === "playing" ? ((now.dur ?? 480) - Math.min(now.pos, now.dur ?? 480)) * 1000 + 120000 : 600000;
  const silent = loaded && tick !== null && (now === null || (age !== null && age > limit));
  const notice = (key: string, text: string) => (
    <div key={key} data-remote-notice={key} role="status" className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13.5px] font-semibold"
      style={{ background: "color-mix(in srgb, var(--color-orange) 16%, transparent)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--color-orange) 45%, transparent)" }}>
      <TriangleAlert size={18} aria-hidden className="mt-px shrink-0 text-[var(--color-orange)]" /><span className="min-w-0">{text}</span>
    </div>
  );

  return (
    <div className="space-y-4 pb-2" data-remote={id} data-line={joined ? "on" : "off"} data-remote-state={now?.state ?? "none"} data-remote-seq={seq}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        <div className="min-w-0 flex-1 basis-40"><span className="font-extrabold">{screen.name}</span>{music && <span className="text-steel"> · {music.name}</span>}</div>
        <span className="inline-flex items-center gap-2 font-semibold text-steel" data-remote-line>
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: joined ? "var(--color-green)" : "var(--color-label-3)" }} aria-hidden />{joined ? "Live" : "Updating every few seconds"}
        </span>
      </div>

      {now?.state === "blocked" && notice("blocked", "The TV is waiting for a tap — tap the TV screen once, or press OK on its remote, to start the sound.")}
      {now?.vol_fixed === true && notice("volume", "This TV's browser sets its own volume.")}
      {silent && notice("silent", "The TV has not answered yet — is it open?")}

      <div className="rounded-2xl bg-[var(--color-fill)] p-4 min-w-0" data-remote-now>
        <div className="text-[12.5px] font-bold uppercase tracking-[0.1em] text-steel">{now ? STATE_TEXT[now.state] : loaded ? "No report yet" : "Reading the TV…"}</div>
        <div className="mt-1 truncate text-[19px] font-extrabold" title={title} data-remote-title>{title}</div>
        <div className="mt-3 h-2 rounded-full overflow-hidden bg-[var(--color-fill-2)]" role="progressbar" aria-label="Song progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} data-remote-progress>
          <div className="h-full rounded-full bg-[var(--color-tint)]" style={{ width: `${pct}%`, transition: "width 1s linear" }} />
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[12.5px] text-steel num">
          <span>{fmtLength(pos)}</span>
          <span className="min-w-0 truncate text-right">{nowAt !== null && tick !== null ? `Reported ${seen.format(nowAt)}` : ""}{dur ? ` · ${fmtLength(dur)}` : ""}</span>
        </div>
      </div>

      <div className="flex items-center justify-center gap-5" data-remote-transport>
        <button type="button" aria-label="Previous song" disabled={!hasMusic} onClick={() => void press("prev")} data-remote-btn="prev"
          className={cn(ctl, "h-14 w-14 bg-[var(--color-fill-2)] text-[var(--color-label)]")}><SkipBack size={24} aria-hidden /></button>
        <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => void press(playing ? "pause" : "play")} data-remote-btn={playing ? "pause" : "play"}
          className={cn(ctl, "h-16 w-16 bg-[var(--color-tint)] text-white")}>{playing ? <Pause size={28} aria-hidden /> : <Play size={28} aria-hidden />}</button>
        <button type="button" aria-label="Next song" disabled={!hasMusic} onClick={() => void press("next")} data-remote-btn="next"
          className={cn(ctl, "h-14 w-14 bg-[var(--color-fill-2)] text-[var(--color-label)]")}><SkipForward size={24} aria-hidden /></button>
      </div>

      <div className="flex items-center gap-2">
        <button type="button" aria-label="Volume down" onClick={() => setVol(volume - 5)} className={small} data-remote-vol-down><Minus size={18} aria-hidden /></button>
        <Volume2 size={18} aria-hidden className="hidden sm:block shrink-0 text-steel" />
        <input type="range" min={0} max={100} step={1} value={volume} aria-label="Volume" onChange={(e) => setVol(Number(e.target.value))}
          className="range min-w-0 flex-1" style={{ "--pct": `${volume}%` } as CSSProperties} data-remote-volume />
        <button type="button" aria-label="Volume up" onClick={() => setVol(volume + 5)} className={small} data-remote-vol-up><Plus size={18} aria-hidden /></button>
        <span className="w-11 shrink-0 text-right text-[13px] font-bold num" data-remote-volume-value>{volume}%</span>
      </div>

      {music && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={mode.shuffle} onClick={() => void changeMode(!mode.shuffle, null)} data-remote-shuffle={mode.shuffle ? "on" : "off"}
            className={cn("svc-btn sm !px-4 !min-h-11", mode.shuffle ? "go" : "quiet !bg-[var(--color-fill-2)]")}><Shuffle size={16} aria-hidden /> Shuffle</button>
          <div className="flex items-center gap-2 min-w-0 flex-1 basis-48" data-remote-repeat={mode.repeat}>
            <Repeat size={16} aria-hidden className="shrink-0 text-steel" />
            <Segmented className="min-w-0 flex-1 [&>button]:flex-1 [&>button]:min-w-0 [&>button]:!px-2" value={mode.repeat} onChange={(v) => void changeMode(null, v)}
              options={[{ value: "all", label: "All" }, { value: "one", label: "One" }, { value: "off", label: "Off" }]} />
          </div>
        </div>
      )}

      {music
        ? hasMusic
          ? (
            <ul className="max-h-[38vh] overflow-y-auto space-y-1.5 rounded-2xl" aria-label="Songs" data-remote-songs>
              {music.items.map((sid, i) => {
                const m = media.get(sid); const on = cur === sid;
                return (
                  <li key={sid}>
                    <button type="button" onClick={() => void press("jump", { item: sid })} aria-current={on ? "true" : undefined} data-remote-song={sid}
                      className={cn("flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl px-3 py-1.5 text-left", on ? "bg-[var(--color-tint)] text-white" : "bg-[var(--color-fill)]")}>
                      <span className="w-5 shrink-0 text-center text-[12.5px] font-extrabold opacity-70">{on ? <Music size={15} aria-hidden className="mx-auto" /> : i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">{m ? songTitle(m.name) : "Missing song"}</span>
                      <span className="shrink-0 text-[12.5px] opacity-70 num">{m?.duration_ms ? fmtLength(m.duration_ms / 1000) : ""}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
          : <p className="text-[13.5px] text-steel">This music loop has no songs yet.</p>
        : <p className="text-[13.5px] text-steel">Pick music for this TV to choose songs here.</p>}
    </div>
  );
}
