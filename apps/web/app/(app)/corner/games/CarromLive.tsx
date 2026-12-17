"use client";
/**
 * Carrom live (T10): a match against a colleague on their own device. It counts on the board: the server closes both rounds
 * with points (0–9) + 10 for the winner (0236 `_corner_match_close`), unless new work locked either player during it.
 *
 *  lobby    `corner_match_list()` every 3 s (the open tables of this property); **Open a table** → `corner_match_open(session)`,
 *           **Join** → `corner_match_join(match, session)`. Both need this round's server session (none offline).
 *  waiting  the host waits for a guest; Cancel → `corner_match_leave`.
 *  playing  the shooter plays the shot here, sends it (`corner_match_shot` with the hash of the resting board) and animates it;
 *           the other device replays it from its own board (`replayShot`) and checks the hash: a mismatch → `corner_match_flag`
 *           (disputed, nobody scores). Shots arrive on the match's private line (`joinMatchLine`) and by `corner_match_get`
 *           every 2 s (5 s while the line is up) — the poll is the truth, the line only makes it fast.
 *  the end  the server's status (`done` / `left` / `disputed` / `expired`) ends the round here: `onEnd` with score 0 — the
 *           frame's `corner_session_end` then reads back what the match already wrote. The clock: whoever is to shoot when their
 *           time is up sends a clock shot (`clockShot`) that ends the match, the leader winning.
 *  leaving  a close, the page going away, or a lock → `corner_match_leave`, fired and forgotten.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, Loader2, RefreshCw, Users } from "lucide-react";
import { Button, cn } from "@/components/ui";
import { getClient } from "@/lib/supabase/lazy";
import { sfx, type GameProps } from "@/lib/corner/kit";
import { BASE_X0, BASE_X1, placeStriker, type Shot } from "@/lib/corner/carromPhysics";
import { endOnClock, newMatch, type Match } from "@/lib/corner/carromRules";
import {
  asLiveRow, asTables, asWireShot, clockShot, playShot, replayShot, shotArgs, sideOf,
  type LiveRow, type Role, type TableRow, type WireShot,
} from "@/lib/corner/carromLive";
import { joinMatchLine } from "@/lib/corner/line";
import { CarromTable, useCoinVars, type TableAnim } from "./CarromTable";

type Phase = "lobby" | "waiting" | "playing" | "over";
type Ended = { status: LiveRow["status"]; seq: number; winner: LiveRow["winner"]; why: string | null };

const ENDED: readonly string[] = ["done", "left", "disputed", "expired"];

const said = (e: unknown, fallback: string): string => {
  const m = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";
  if (/failed to fetch|network|load failed|timed? ?out/i.test(m)) return "Could not reach the server. Check the connection and try again.";
  return m && m.length < 160 && !/^[A-Z0-9]{5}$/.test(m) ? m : fallback;
};

export default function CarromLive(props: GameProps & { onBack: () => void }) {
  const { session, paused, timeUp, locked, onScore, onEnd, onLive, onBack } = props;
  const coin = useCoinVars();

  const [phase, setPhase] = useState<Phase>("lobby");
  const [tables, setTables] = useState<TableRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);   // 'open' or a match id being joined
  const [err, setErr] = useState<string | null>(null);
  const [row, setRow] = useState<LiveRow | null>(null);
  const [me, setMe] = useState<Role>("host");
  const [match, setMatch] = useState<Match>(() => newMatch());
  const [strikerX, setStrikerX] = useState(500);
  const [anim, setAnim] = useState<TableAnim | null>(null);
  const [lineUp, setLineUp] = useState(false);
  const [endNote, setEndNote] = useState<string | null>(null);

  const clientRef = useRef<SupabaseClient | null>(null);
  const client = useCallback(async () => (clientRef.current ??= await getClient()), []);

  /* the match as this device has played it — refs, because the line and the poll arrive outside React */
  const matchRef = useRef(match);
  const seqRef = useRef(0);
  const meRef = useRef<Role>("host");
  const idRef = useRef<string | null>(null);
  const phaseRef = useRef<Phase>("lobby");
  const queue = useRef(new Map<number, WireShot>());
  const playingRef = useRef<{ next: Match; seq: number; mine: boolean } | null>(null);   // the shot on screen
  const sendingRef = useRef(false);
  const endedRef = useRef<Ended | null>(null);
  const clockOut = useRef(false);
  const done = useRef(false);
  const leftSent = useRef(false);
  const keyRef = useRef(0);
  const onEndRef = useRef(onEnd);
  const onLiveRef = useRef(onLive);
  useEffect(() => { onEndRef.current = onEnd; onLiveRef.current = onLive; });

  const setPhaseBoth = (p: Phase) => { phaseRef.current = p; setPhase(p); };
  const myTurn = useCallback(() => matchRef.current.winner === null && matchRef.current.turn === sideOf(meRef.current), []);

  /** Leave the table, fired and forgotten (the page may be going away). */
  const leave = useCallback(() => {
    const id = idRef.current;
    if (!id || leftSent.current || done.current) return;
    leftSent.current = true;
    const c = clientRef.current;
    if (c) void c.rpc("corner_match_leave", { p_match: id }).then(() => {}, () => {});
  }, []);

  /** The round is over here: tell the frame once. */
  const finish = useCallback((e: Ended) => {
    if (done.current) return;
    done.current = true;
    let m = matchRef.current;
    if (e.status === "done" && m.winner === null) { m = endOnClock(m); matchRef.current = m; setMatch(m); }
    setAnim(null);
    setPhaseBoth("over");
    const mine = sideOf(meRef.current);
    const words = e.status === "done"
      ? (m.winner === "draw" ? "A draw" : m.winner === mine ? "You win" : "You lose")
      : e.status === "disputed" ? "The two boards did not agree. This match is not counted."
        : e.status === "expired" ? "Nobody joined the table."
          : `The match ended early${e.why ? `: ${e.why}` : ""}. It is not counted.`;
    setEndNote(words);
    sfx(e.status === "done" ? "end" : "bad");
    setTimeout(() => onEndRef.current({
      score: 0,
      stats: { mode: "live", match: idRef.current, status: e.status, winner: e.winner, role: meRef.current, you: m.scores[mine], them: m.scores[mine === 0 ? 1 : 0], shots: m.shots },
    }), e.status === "done" ? 1600 : 900);
  }, []);

  /** Take in what the server said: new shots for the queue, the start of the match, its end. */
  const ingest = useCallback((r: LiveRow) => {
    if (r.match !== idRef.current) return;
    setRow(r);
    for (const s of r.shots) if (s.seq > seqRef.current && !queue.current.has(s.seq)) queue.current.set(s.seq, s);
    if (r.status === "playing" && phaseRef.current === "waiting") {
      setPhaseBoth("playing");
      onLiveRef.current?.();
      sfx("great");
    }
    if (ENDED.includes(r.status) && !endedRef.current) endedRef.current = { status: r.status, seq: r.seq, winner: r.winner, why: r.why };
  }, []);

  /** Ask the server for anything after the last shot played here. */
  const poll = useCallback(async () => {
    const id = idRef.current;
    if (!id || done.current) return;
    try {
      const c = await client();
      const { data, error } = await c.rpc("corner_match_get", { p_match: id, p_after: seqRef.current });
      if (error) throw error;
      const r = asLiveRow(data);
      if (r) { ingest(r); pumpRef.current(); }
    } catch { /* offline for a moment: the next poll tries again */ }
  }, [client, ingest]);

  /** Send this device's shot; on a doubtful answer, check what the server kept. */
  const send = useCallback(async (args: ReturnType<typeof shotArgs>) => {
    sendingRef.current = true;
    const c = await client();
    const once = async () => {
      const { data, error } = await c.rpc("corner_match_shot", args);
      if (error) throw error;
      return asLiveRow(data);
    };
    try {
      let r: LiveRow | null = null;
      try { r = await once(); }
      catch (e) {
        // the first call may have landed: if the server has this shot with this hash, it is in
        const { data } = await c.rpc("corner_match_get", { p_match: args.p_match, p_after: args.p_seq - 1 });
        const g = asLiveRow(data);
        const kept = g?.shots.find((s) => s.seq === args.p_seq);
        if (g && kept && kept.hash === args.p_hash) r = g;
        else if (g && ENDED.includes(g.status)) r = g;
        else { await new Promise((ok) => setTimeout(ok, 1200)); try { r = await once(); } catch { throw e; } }
      }
      if (r) ingest({ ...r, shots: r.shots.filter((s) => s.seq !== args.p_seq) });
    } catch (e) {
      setErr(said(e, "The shot could not be sent."));
      leave();
      endedRef.current ??= { status: "left", seq: seqRef.current, winner: null, why: "the shot could not be sent" };
    } finally {
      sendingRef.current = false;
      pumpRef.current();
    }
  }, [client, ingest, leave]);

  /** Put a shot on the screen; `onAnimDone` applies it. */
  const show = useCallback((next: Match, seq: number, mine: boolean, frames: TableAnim["frames"], x: number) => {
    playingRef.current = { next, seq, mine };
    keyRef.current += 1;
    setStrikerX(x);
    setAnim({ key: keyRef.current, frames });
  }, []);

  /** One step of the match: the next shot from the other device, the end, or this device's clock shot. */
  const pumpRef = useRef<() => void>(() => {});
  pumpRef.current = () => {
    if (done.current || playingRef.current) return;
    const m = matchRef.current;
    const w = queue.current.get(seqRef.current + 1);
    if (w) {
      queue.current.delete(w.seq);
      if (w.by === meRef.current) { seqRef.current = w.seq; pumpRef.current(); return; }   // our own, already played here
      const r = replayShot(m, w);
      if (!r.ok) {
        const id = idRef.current;
        endedRef.current ??= { status: "disputed", seq: w.seq, winner: null, why: null };
        void client().then((c) => c.rpc("corner_match_flag", { p_match: id, p_seq: w.seq, p_hash: w.hash })).then((x) => {
          const g = asLiveRow(x.data);
          if (g) ingest(g);
          pumpRef.current();
        }, () => pumpRef.current());
        return;
      }
      show(r.next, w.seq, false, r.sim.frames ?? [], r.sim.shot.x);
      return;
    }
    const e = endedRef.current;
    if (e && (e.status !== "done" || seqRef.current >= e.seq) && !sendingRef.current) { finish(e); return; }
    if (e || sendingRef.current) return;
    if (phaseRef.current === "playing" && clockOut.current && myTurn()) {
      const { sim, next } = clockShot(m);
      const seq = seqRef.current + 1;
      void send(shotArgs(idRef.current as string, seq, sim, next));
      seqRef.current = seq; matchRef.current = next; setMatch(next);
    }
  };

  const onAnimDone = useCallback((key: number) => {
    const p = playingRef.current;
    if (!p || key !== keyRef.current) return;
    playingRef.current = null;
    if (p.seq > seqRef.current) { seqRef.current = p.seq; }
    matchRef.current = p.next;
    setMatch(p.next);
    setAnim(null);
    setStrikerX(placeStriker(p.next.board, p.next.turn, 500));
    if (p.next.last?.foul) sfx("bad");
    else if (p.next.last && (p.next.last.own > 0 || p.next.last.queen === "covered")) sfx(p.next.last.by === sideOf(meRef.current) ? "good" : "click");
    onScore(p.next.scores[sideOf(meRef.current)]);
    pumpRef.current();
  }, [onScore]);

  /* this device shoots */
  const shoot = useCallback((s: Shot) => {
    if (done.current || playingRef.current || sendingRef.current || endedRef.current || !myTurn() || phaseRef.current !== "playing") return;
    const m = matchRef.current;
    const { sim, next } = playShot(m, { ...s, p: m.turn });
    const seq = seqRef.current + 1;
    void send(shotArgs(idRef.current as string, seq, sim, next));
    show(next, seq, true, sim.frames ?? [], sim.shot.x);
  }, [send, show, myTurn]);

  /* the lobby: the open tables, every 3 s */
  useEffect(() => {
    if (phase !== "lobby" || !session) return;
    let alive = true;
    const load = async () => {
      try {
        const c = await client();
        const { data, error } = await c.rpc("corner_match_list");
        if (!error && alive) setTables(asTables(data).filter((t) => !t.mine));
      } catch { /* the next tick tries again */ }
    };
    void load();
    const id = setInterval(load, 3000);
    return () => { alive = false; clearInterval(id); };
  }, [phase, session, client]);

  /* the match's line and the poll */
  const topic = row?.topic ?? null;
  const active = phase === "waiting" || phase === "playing";
  useEffect(() => {
    if (!topic || !active) return;
    let stop = () => {};
    let alive = true;
    void client().then((c) => {
      if (!alive) return;
      stop = joinMatchLine(c, topic, (ev, payload) => {
        if (ev === "shot") {
          const w = asWireShot(payload);
          if (w && w.seq > seqRef.current) { queue.current.set(w.seq, w); pumpRef.current(); }
        } else void poll();   // a join or an end: read the whole match
      }, setLineUp);
    });
    return () => { alive = false; stop(); };
  }, [topic, active, client, poll]);

  useEffect(() => {
    if (phase !== "waiting" && phase !== "playing") return;
    const id = setInterval(() => void poll(), lineUp ? 5000 : 2000);
    return () => clearInterval(id);
  }, [phase, lineUp, poll]);

  /* the clock */
  useEffect(() => {
    if (!timeUp || done.current) return;
    if (phaseRef.current === "lobby") { done.current = true; onEndRef.current({ score: 0, stats: { mode: "live", status: "none" } }); return; }
    if (phaseRef.current === "waiting") { leave(); endedRef.current ??= { status: "expired", seq: 0, winner: null, why: null }; pumpRef.current(); return; }
    clockOut.current = true;
    pumpRef.current();
  }, [timeUp, leave]);

  /* a lock, the page going away, or this screen closing: leave the table */
  useEffect(() => { if (locked) leave(); }, [locked, leave]);
  useEffect(() => {
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, [leave]);

  /* ───────── actions ───────── */

  const begin = (r: LiveRow, role: Role) => {
    idRef.current = r.match;
    meRef.current = role; setMe(role);
    const fresh = newMatch();
    matchRef.current = fresh; setMatch(fresh);
    seqRef.current = 0; queue.current.clear(); endedRef.current = null; clockOut.current = false; leftSent.current = false;
    setStrikerX(placeStriker(fresh.board, 0, 500));
    setRow(r);
    onScore(0);
    if (r.status === "playing") { setPhaseBoth("playing"); onLiveRef.current?.(); sfx("great"); }
    else setPhaseBoth("waiting");
    ingest(r);
    pumpRef.current();
  };

  const openTable = async () => {
    if (!session || busy) return;
    setBusy("open"); setErr(null);
    try {
      const c = await client();
      const { data, error } = await c.rpc("corner_match_open", { p_session: session });
      if (error) throw error;
      const r = asLiveRow(data);
      if (!r) throw new Error("The table did not open.");
      sfx("tap");
      begin(r, "host");
    } catch (e) { setErr(said(e, "The table did not open.")); }
    finally { setBusy(null); }
  };

  const join = async (t: TableRow) => {
    if (!session || busy) return;
    setBusy(t.match); setErr(null);
    try {
      const c = await client();
      const { data, error } = await c.rpc("corner_match_join", { p_match: t.match, p_session: session });
      if (error) throw error;
      const r = asLiveRow(data);
      if (!r) throw new Error("Could not sit at that table.");
      begin(r, "guest");
    } catch (e) { setErr(said(e, "Could not sit at that table.")); setTables((ts) => ts.filter((x) => x.match !== t.match)); }
    finally { setBusy(null); }
  };

  const cancel = () => {
    leave();
    idRef.current = null; setRow(null);
    setPhaseBoth("lobby");
    onBack();
  };

  /* ───────── the lobby ───────── */
  if (phase === "lobby") {
    return (
      <div className="h-full w-full min-h-0 overflow-y-auto grid place-items-center p-4" data-game-root="carrom" data-carrom-live="lobby">
        <div className="w-full max-w-[440px] space-y-4">
          <button type="button" onClick={onBack} className="min-h-11 inline-flex items-center gap-1 text-sm font-semibold text-[var(--color-tint)]" data-live-back>
            <ArrowLeft size={16} aria-hidden /> Other ways to play
          </button>
          <div>
            <h2 className="text-xl font-semibold flex items-center gap-2"><Users size={20} aria-hidden /> Play a colleague</h2>
            <p className="text-sm text-[var(--color-label-2)]">Each of you on your own phone. First to 5 wins. The match counts on the board.</p>
          </div>
          {!session ? (
            <p className="rounded-2xl bg-[var(--color-fill)] p-4 text-sm" data-live-offline>Playing a colleague needs the connection. Try again when you are online.</p>
          ) : (
            <>
              <Button type="button" size="lg" className="w-full" loading={busy === "open"} disabled={!!busy || paused} onClick={() => void openTable()} data-live-open>Open a table</Button>
              <section className="rounded-2xl bg-[var(--color-fill)] p-3 space-y-2" aria-live="polite">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h3 className="text-[13px] font-semibold">Open tables</h3>
                  <RefreshCw size={14} aria-hidden className="text-[var(--color-label-3)]" />
                </div>
                {tables.length === 0 ? (
                  <p className="px-1 pb-1 text-[13px] text-[var(--color-label-2)]" data-live-none>No one is waiting. Open a table, and a colleague can join it from their phone.</p>
                ) : tables.map((t) => (
                  <div key={t.match} className="flex items-center gap-3 rounded-xl bg-[var(--color-card)] px-3 py-2 min-w-0" data-live-table={t.match}>
                    <span className="min-w-0 flex-1 truncate font-semibold">{t.name}</span>
                    <Button type="button" size="sm" className="min-h-11 min-w-20" loading={busy === t.match} disabled={!!busy || paused} onClick={() => void join(t)} data-live-join={t.match}>Join</Button>
                  </div>
                ))}
              </section>
            </>
          )}
          {err && <p className="text-sm text-[var(--color-red)] break-words" role="alert" data-live-error>{err}</p>}
        </div>
      </div>
    );
  }

  /* ───────── waiting for a guest ───────── */
  if (phase === "waiting") {
    return (
      <div className="h-full w-full min-h-0 overflow-y-auto grid place-items-center p-4" data-game-root="carrom" data-carrom-live="waiting">
        <div className="w-full max-w-[400px] space-y-4 text-center">
          <Loader2 size={28} className="mx-auto animate-spin text-[var(--color-tint)]" aria-hidden />
          <h2 className="text-xl font-semibold">Waiting for a colleague</h2>
          <p className="text-sm text-[var(--color-label-2)]">Ask them to open Staff corner → Games → Carrom → Play a colleague, and tap <b>Join</b> next to your name.</p>
          <Button type="button" variant="gray" className="w-full" onClick={cancel} data-live-cancel>Close the table</Button>
          {err && <p className="text-sm text-[var(--color-red)] break-words" role="alert">{err}</p>}
        </div>
      </div>
    );
  }

  /* ───────── the match ───────── */
  const mine = sideOf(me);
  const flipped = mine === 1;
  const them = me === "host" ? row?.guest?.name ?? "Your colleague" : row?.host.name ?? "Your colleague";
  const yourTurn = phase === "playing" && match.winner === null && match.turn === mine;
  const interactive = yourTurn && !anim && !paused && !locked && !endedRef.current && !clockOut.current;
  const sliderValue = flipped ? BASE_X0 + BASE_X1 - strikerX : strikerX;
  const last = match.last;
  const note = !last ? "" : last.foul ? `Foul by ${last.by === mine ? "you" : them}: the striker went in.`
    : last.queen === "covered" ? `${last.by === mine ? "You" : them} covered the queen: +3.`
      : last.own > 0 ? `${last.by === mine ? "You" : them} pocketed ${last.own === 1 ? "a coin" : `${last.own} coins`}.${last.again ? " Shoot again." : ""}`
        : "";

  return (
    <div className="h-full w-full min-h-0 min-w-0 flex flex-col gap-2 p-2" data-game-root="carrom" data-carrom-live={phase} data-live-turn={yourTurn ? "me" : "them"} data-live-seq={seqRef.current} data-live-role={me}>
      <div className="shrink-0 grid grid-cols-2 gap-2">
        {([mine, mine === 0 ? 1 : 0] as const).map((p) => (
          <div key={p} data-live-score={p === mine ? "me" : "them"}
            className={cn("min-w-0 rounded-xl px-3 py-2 flex items-center gap-2 border-2 bg-[var(--color-fill)]", match.turn === p && match.winner === null && phase === "playing" ? "border-[var(--color-tint)]" : "border-transparent")}>
            <span aria-hidden className="size-5 shrink-0 rounded-full border-2 border-[var(--color-label-3)]" style={{ background: p === 0 ? coin.white : coin.black }} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold truncate">{p === mine ? "You" : them}</div>
              <div className="text-[11px] text-[var(--color-label-2)] truncate">{p === 0 ? "White" : "Black"}</div>
            </div>
            <div className="num text-2xl font-semibold" translate="no">{match.scores[p]}</div>
          </div>
        ))}
      </div>
      <div className="shrink-0 min-w-0" aria-live="polite">
        <div className={cn("text-lg font-semibold", phase === "over" && "text-[var(--color-tint)]")} data-live-banner>
          {phase === "over" ? endNote : yourTurn ? (clockOut.current ? "Time is up — ending the match…" : "Your shot") : `${them}'s shot`}
        </div>
        <div className="text-[13px] text-[var(--color-label-2)] min-h-[1.25rem] truncate">{note}{!lineUp && phase === "playing" ? " · Slow line: shots may take a moment." : ""}</div>
      </div>
      <div className="flex-1 min-h-0 min-w-0">
        <CarromTable match={match} strikerX={strikerX} onStrikerX={setStrikerX} interactive={interactive} flipped={flipped}
          paused={paused} anim={anim} onAnimDone={onAnimDone} onShot={shoot} />
      </div>
      <label className="shrink-0 flex items-center gap-3 min-w-0">
        <span className="text-[13px] font-semibold shrink-0">Striker</span>
        <input type="range" min={BASE_X0} max={BASE_X1} step={1} value={sliderValue} disabled={!interactive}
          aria-label="Striker position on your base line"
          onChange={(e) => { const v = Number(e.target.value); setStrikerX(placeStriker(match.board, match.turn, flipped ? BASE_X0 + BASE_X1 - v : v)); }}
          className="flex-1 min-w-0 h-11 accent-[var(--color-tint)] disabled:opacity-40" data-carrom-slider />
      </label>
      {err && <p className="shrink-0 text-sm text-[var(--color-red)] break-words" role="alert">{err}</p>}
    </div>
  );
}
