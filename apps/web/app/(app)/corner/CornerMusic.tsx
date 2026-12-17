"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Settings2, Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1, Music2, Smartphone, TriangleAlert, RefreshCw } from "lucide-react";
import { Button, Card, Empty, Switch, cn } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { getClient } from "@/lib/supabase/lazy";
import { songTitle, fmtLength, type FeedMusic } from "@/lib/signage";
import { CORNER_NEEDS_DB, cornerMissing, sameISTDay } from "@/lib/corner";
import { asCornerMusic, fmtMB, loopBytes, loopSeconds, playableLoops, KEEP_CAP_BYTES, type CornerMusic as Answer } from "@/lib/corner/musicRead";
import { useCornerMusic, keepLoop, forgetLoop, isKept, isLoopFullyKept, keptBytes, onMobile, type KeepResult } from "@/lib/corner/music";

type Load = { phase: "loading" } | { phase: "error"; text: string } | { phase: "ready"; music: Answer };

/** "3:00 pm", or "Thu 3:00 pm" when the next break is not today in India. */
function breakAt(iso: string): string {
  const t = fmtTime(iso);
  if (sameISTDay(iso, new Date())) return t;
  return `${new Date(iso).toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" })} ${t}`;
}

const REPEAT_WORDS = { all: "Repeats the loop", one: "Repeats one song", off: "Plays once" } as const;

/**
 * The Music tab of the Staff corner (0235): the loops the owner picked, one player that keeps going while the person moves around the
 * app (the engine lives in lib/corner/music.ts, not in this component), and "Keep on this phone" per loop. The loop decides the
 * order, shuffle and repeat — they are shown, not chosen.
 */
export function CornerMusic({ canSetup, toSetup, musicOn }: { canSetup: boolean; toSetup: () => void; musicOn: boolean }) {
  const [st, setSt] = useState<Load>({ phase: "loading" });
  const alive = useRef(true);
  const { load } = useCornerMusic();

  const fetchIt = useCallback(async () => {
    try {
      const s = await getClient();
      const { data, error } = await s.rpc("corner_music");
      if (!alive.current) return;
      if (error) { setSt((p) => (p.phase === "ready" ? p : { phase: "error", text: cornerMissing(error) ? CORNER_NEEDS_DB : error.message || "The music could not be loaded." })); return; }
      const m = asCornerMusic(data);
      if (!m) { setSt((p) => (p.phase === "ready" ? p : { phase: "error", text: "The music did not read. Try again." })); return; }
      load(playableLoops(m));
      setSt({ phase: "ready", music: m });
    } catch {
      if (alive.current) setSt((p) => (p.phase === "ready" ? p : { phase: "error", text: "The music could not be loaded. Check the connection and try again." }));
    }
  }, [load]);

  useEffect(() => {
    alive.current = true;
    if (musicOn) void fetchIt(); else setSt({ phase: "loading" });
    const onVisible = () => { if (document.visibilityState === "visible" && musicOn) void fetchIt(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive.current = false; document.removeEventListener("visibilitychange", onVisible); };
  }, [fetchIt, musicOn]);

  const toSetupBtn = canSetup ? <Button type="button" onClick={toSetup} data-corner-to-setup><Settings2 size={16} /> Open Setup</Button> : undefined;

  if (!musicOn) return <OffState canSetup={canSetup} action={toSetupBtn} />;
  if (st.phase === "loading") return <div className="space-y-3" data-corner-music data-state="loading" aria-busy="true"><div className="shimmer h-24 rounded-2xl" /><div className="shimmer h-40 rounded-2xl" /></div>;
  if (st.phase === "error") {
    return (
      <div data-corner-music data-state="error">
        <Empty icon="inbox" title="The music could not be loaded" hint={st.text}
          action={<Button type="button" variant="gray" onClick={() => { setSt({ phase: "loading" }); void fetchIt(); }} data-corner-music-retry><RefreshCw size={16} /> Try again</Button>} />
      </div>
    );
  }

  const m = st.music;
  if (!m.on) {
    if (m.why === "signage") return <div data-corner-music data-state="signage"><Empty icon="inbox" title="Music is not available" hint="Music uses the TV signage add-on, which is off for this property." /></div>;
    if (m.why === "break") {
      return (
        <div data-corner-music data-state="break">
          <Empty icon="inbox" title="Music plays in the break" hint={m.next_break ? `Music plays in the break — next at ${breakAt(m.next_break)}` : "Music plays in the break. No break window is set yet."} />
        </div>
      );
    }
    return <OffState canSetup={canSetup} action={toSetupBtn} />;
  }
  if (!m.loops.length) {
    return (
      <div data-corner-music data-state="empty">
        <Empty icon="inbox" title="No music yet" hint={canSetup ? "The owner has not picked any music yet. Pick the loops in Setup." : "The owner has not picked any music yet."} action={toSetupBtn} />
      </div>
    );
  }
  return <Ready loops={m.loops} />;
}

function OffState({ canSetup, action }: { canSetup: boolean; action: React.ReactNode }) {
  return (
    <div data-corner-music data-state="off">
      <Empty icon="inbox" title="Music is switched off"
        hint={canSetup ? "Switch music on in Setup, then pick the loops the team hears." : "The owner can switch music on in Setup."}
        action={action} />
    </div>
  );
}

/* ───────── the loops and the player ───────── */

function Ready({ loops }: { loops: FeedMusic[] }) {
  const mu = useCornerMusic();
  const { loop, track, playing, position, duration, blocked, error } = mu;
  const [seeking, setSeeking] = useState<number | null>(null);
  const shown = seeking ?? position;
  const now = loop ?? null;
  const total = duration > 0 ? duration : track?.duration_ms ? track.duration_ms / 1000 : 0;
  const keptNow = keptBytes();

  return (
    <div className="space-y-5" data-corner-music data-state="ready">
      <Card className="space-y-4" data-now-playing={track ? track.id : "none"}>
        <div className="flex items-start gap-3 min-w-0">
          <span className="h-10 w-10 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-label-2)]"><Music2 size={18} /></span>
          <div className="min-w-0 pt-0.5">
            <div className="text-[13px] font-semibold text-[var(--color-label-2)]">{track ? "Now playing" : "Pick a loop to play"}</div>
            <div className="text-base font-semibold break-words" data-track-title>{track ? songTitle(track.name) : "Nothing is playing"}</div>
            {now && <div className="footnote truncate">{now.name}</div>}
          </div>
        </div>

        {blocked && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--color-orange-2)] px-4 py-3" role="status" data-tap-to-start>
            <span className="text-sm min-w-0 flex-1 basis-[12rem]">Your phone wants a tap before it plays sound.</span>
            <Button type="button" onClick={() => { void mu.play(); }} data-tap-start><Play size={16} /> Tap to start</Button>
          </div>
        )}
        {error && !blocked && <div role="alert" className="flex items-start gap-2 rounded-xl bg-[var(--color-red-2)] text-[var(--color-red)] px-4 py-2.5 text-sm" data-music-error><TriangleAlert size={16} className="mt-0.5 shrink-0" /><span className="min-w-0 break-words">{error}</span></div>}

        <div className="space-y-1">
          <input type="range" min={0} max={Math.max(1, Math.round(total))} step={1} value={Math.min(Math.round(shown), Math.max(1, Math.round(total)))} disabled={!track || total <= 0}
            aria-label="Seek" data-seek
            onChange={(e) => setSeeking(Number(e.target.value))}
            onPointerUp={() => { if (seeking !== null) { mu.seek(seeking); setSeeking(null); } }}
            onKeyUp={() => { if (seeking !== null) { mu.seek(seeking); setSeeking(null); } }}
            onBlur={() => { if (seeking !== null) { mu.seek(seeking); setSeeking(null); } }}
            className="w-full h-11 accent-[var(--color-tint)] bg-transparent" />
          <div className="flex justify-between footnote num" data-times>
            <span>{fmtLength(shown)}</span><span>{total > 0 ? fmtLength(total) : "–:––"}</span>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3">
          <button type="button" aria-label="Previous song" disabled={!now} onClick={() => mu.prev()} data-prev
            className="h-12 w-12 rounded-full grid place-items-center bg-[var(--color-fill)] text-[var(--color-label)] disabled:opacity-40"><SkipBack size={20} /></button>
          <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => { void mu.toggle(); }} data-play-pause
            className="h-14 w-14 rounded-full grid place-items-center bg-[var(--color-label)] text-[var(--color-on-label)]">{playing ? <Pause size={24} /> : <Play size={24} />}</button>
          <button type="button" aria-label="Next song" disabled={!now} onClick={() => mu.next()} data-next
            className="h-12 w-12 rounded-full grid place-items-center bg-[var(--color-fill)] text-[var(--color-label)] disabled:opacity-40"><SkipForward size={20} /></button>
        </div>

        {now && (
          <div className="flex flex-wrap justify-center gap-2" data-loop-badges>
            <Badge on={now.shuffle} icon={<Shuffle size={13} />} text={now.shuffle ? "Shuffled" : "In order"} />
            <Badge on icon={now.repeat === "one" ? <Repeat1 size={13} /> : <Repeat size={13} />} text={REPEAT_WORDS[now.repeat]} />
          </div>
        )}
      </Card>

      <div className="grid gap-3 grid-cols-[repeat(1,minmax(0,1fr))] lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        {loops.map((l) => <LoopCard key={l.id} l={l} active={loop?.id === l.id} />)}
      </div>

      {keptNow > 0 && <p className="footnote" data-kept-total>{`${fmtMB(keptNow)} kept on this phone, of ${fmtMB(KEEP_CAP_BYTES)} that can be kept.`}</p>}
      <p className="footnote" data-music-footnote>Music keeps playing while you move around the app.</p>
    </div>
  );
}

function Badge({ on, icon, text }: { on: boolean; icon: React.ReactNode; text: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 h-8 text-[12.5px] font-semibold", on ? "bg-[var(--color-fill)] text-[var(--color-label)]" : "bg-[var(--color-fill)] text-[var(--color-label-2)]")}>{icon}{text}</span>
  );
}

function LoopCard({ l, active }: { l: FeedMusic; active: boolean }) {
  const mu = useCornerMusic();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);          // on mobile data: say so, then wait for "Keep anyway"
  const [note, setNote] = useState<{ err: boolean; text: string } | null>(null);
  const kept = isLoopFullyKept(l);
  const anyKept = l.items.some((t) => isKept(t.id));
  const secs = loopSeconds(l);
  const bytes = loopBytes(l);
  const playingHere = active && mu.playing;

  const say = (r: KeepResult) => {
    if (r.reason === "mobile") { setAsk(true); setNote(null); return; }
    setAsk(false);
    if (r.reason === "cap") setNote({ err: true, text: `That is ${fmtMB(r.over ?? 0)} more than the ${fmtMB(KEEP_CAP_BYTES)} a phone keeps. Forget another loop first.` });
    else if (r.reason === "storage") setNote({ err: true, text: "This phone does not let the app keep files." });
    else if (r.reason === "failed") setNote({ err: true, text: r.kept > 0 ? `${r.kept} of ${r.total} songs are kept; the rest did not arrive. Try again.` : "The songs did not arrive. Check the connection and try again." });
    else setNote({ err: false, text: `${r.kept} ${r.kept === 1 ? "song is" : "songs are"} kept. This loop plays with no connection.` });
  };
  const keep = async (mobileOk: boolean) => {
    if (busy) return;
    setBusy(true); setNote(null);
    try { say(await keepLoop(l, { mobileOk })); } finally { setBusy(false); }
  };
  const flip = (v: boolean) => {
    if (busy) return;
    if (v) { if (onMobile()) { setAsk(true); setNote(null); return; } void keep(false); }
    else { setAsk(false); setBusy(true); void forgetLoop(l.id).then(() => setNote({ err: false, text: "Forgotten. The songs are off this phone." })).finally(() => setBusy(false)); }
  };

  return (
    <Card className={cn("space-y-3 min-w-0", active && "ring-2 ring-[var(--color-tint)]")} data-loop={l.id} data-active={active ? "true" : "false"}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold truncate">{l.name}</h3>
          <p className="footnote">{`${l.items.length} ${l.items.length === 1 ? "song" : "songs"}${secs !== null ? ` · ${fmtLength(secs)}` : ""}${l.shuffle ? " · shuffled" : ""}`}</p>
        </div>
        <button type="button" aria-label={playingHere ? `Pause ${l.name}` : `Play ${l.name}`} onClick={() => { if (active) void mu.toggle(); else void mu.play(l.id); }} data-loop-play
          className="h-11 w-11 rounded-full grid place-items-center bg-[var(--color-label)] text-[var(--color-on-label)]">{playingHere ? <Pause size={18} /> : <Play size={18} />}</button>
      </div>

      <label className="flex items-center justify-between gap-4 min-h-[56px] cursor-pointer border-t border-[var(--color-separator)] pt-2" data-keep={kept ? "on" : anyKept ? "some" : "off"}>
        <span className="min-w-0"><span className="block text-sm font-semibold">Keep on this phone</span><span className="block footnote">{kept ? `Kept, ${fmtMB(bytes)}. Plays with no connection.` : `${fmtMB(bytes)} to keep, so it plays with no connection`}</span></span>
        <Switch on={kept} onChange={flip} name={`Keep ${l.name} on this phone`} />
      </label>

      {ask && (
        <div className="space-y-2 rounded-xl bg-[var(--color-orange-2)] px-4 py-3" role="status" data-mobile-warning>
          <p className="text-sm flex items-start gap-2"><Smartphone size={16} className="mt-0.5 shrink-0" /><span className="min-w-0">You are on mobile data. Keeping this loop downloads {fmtMB(bytes)}.</span></p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => void keep(true)} loading={busy} data-keep-anyway>Keep anyway</Button>
            <Button type="button" size="sm" variant="gray" onClick={() => setAsk(false)}>Not now</Button>
          </div>
        </div>
      )}
      {busy && !ask && <p className="footnote" role="status">Working…</p>}
      {note && <div role={note.err ? "alert" : "status"} data-note={note.err ? "error" : "ok"} className={cn("rounded-xl px-4 py-2.5 text-sm", note.err ? "bg-[var(--color-red-2)] text-[var(--color-red)]" : "bg-[var(--color-green-2)] text-[var(--color-green)]")}>{note.text}</div>}

      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="h-11 text-sm font-semibold text-[var(--color-tint)]" data-loop-songs-toggle>{open ? "Hide the songs" : "Show the songs"}</button>
      {open && (
        <ul className="divide-y divide-[var(--color-separator)] border-t border-[var(--color-separator)]" data-loop-songs>
          {l.items.map((t, i) => {
            const on = active && mu.track?.id === t.id;
            return (
              <li key={t.id}>
                <button type="button" onClick={() => { void mu.play(l.id, i); }} data-song={t.id} aria-current={on ? "true" : undefined}
                  className="w-full min-h-[44px] py-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-left">
                  <span className={cn("min-w-0 truncate text-sm", on ? "font-semibold text-[var(--color-tint)]" : "")}>{songTitle(t.name)}</span>
                  <span className="footnote num">{t.duration_ms ? fmtLength(t.duration_ms / 1000) : ""}{isKept(t.id) ? " · kept" : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
