"use client";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { ToggleLeft, Clock, Timer, Gamepad2, Trophy, Plus, Trash2, Music2 } from "lucide-react";
import { Button, Card, Field, Switch, cn } from "@/components/ui";
import {
  GAMES, DAY_NAMES, MAX_BREAKS, PRIZE_MAX, DAILY_MINUTES, LOCK_MINUTES, validateSettings, cornerMissing, CORNER_NEEDS_DB,
  type BreakMode, type GameKey, type Settings,
} from "@/lib/corner";
import { getClient } from "@/lib/supabase/lazy";
import { asCornerMusic, MAX_MUSIC_LOOPS, type MusicChoice } from "@/lib/corner/musicRead";
import { saveCornerSettings } from "./actions";

type Msg = { err: boolean; text: string } | null;

/** A line under a card: green when it worked, red when it did not. The database's words are plain English and shown as they come. */
function Note({ m }: { m: Msg }) {
  if (!m) return null;
  return (
    <div role={m.err ? "alert" : "status"} data-note={m.err ? "error" : "ok"}
      className={cn("rounded-xl px-4 py-2.5 text-sm", m.err ? "bg-[var(--color-red-2)] text-[var(--color-red)]" : "bg-[var(--color-green-2)] text-[var(--color-green)]")}>{m.text}</div>
  );
}
function Head({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="h-9 w-9 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-label-2)]">{icon}</span>
      <div className="min-w-0 pt-1"><h3 className="text-base font-semibold">{title}</h3>{hint && <p className="text-xs text-[var(--color-label-2)] mt-0.5">{hint}</p>}</div>
    </div>
  );
}

/**
 * The owner's setup: six cards, each saved on its own. A card sends the whole settings — what was last saved with its own fields
 * changed — and shows what the database answers (normalised), not what it was sent. `cur` is that last saved copy.
 */
export function CornerSetup({ initial }: { initial: Settings }) {
  const [cur, setCur] = useState<Settings>(initial);
  const [msg, setMsg] = useState<Record<string, Msg>>({});
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  /** Save one card: `patch` holds only that card's fields, as typed; `after` re-seeds the card from the answer. */
  const save = (card: string, patch: Record<string, unknown>, after: (s: Settings) => void) => start(async () => {
    setBusy(card); setMsg((m) => ({ ...m, [card]: null }));
    const v = validateSettings({ ...cur, ...patch });
    if (!v.ok) { setBusy(null); return setMsg((m) => ({ ...m, [card]: { err: true, text: v.error } })); }
    const res = await saveCornerSettings(v.value);
    setBusy(null);
    if ("error" in res) return setMsg((m) => ({ ...m, [card]: { err: true, text: res.error ?? "Could not save." } }));
    setCur(res.result); after(res.result);
    setMsg((m) => ({ ...m, [card]: { err: false, text: "Saved." } }));
  });
  const common = { cur, save, msg, pending, busy };
  return (
    <div className="grid gap-6 min-w-0 xl:grid-cols-[repeat(2,minmax(0,1fr))] xl:items-start" data-corner-setup>
      <div className="space-y-6 min-w-0">
        <SwitchesCard {...common} />
        <LimitsCard {...common} />
        <PrizeCard {...common} />
      </div>
      <div className="space-y-6 min-w-0">
        <BreaksCard {...common} />
        <GamesCard {...common} />
        <MusicLoopsCard {...common} />
      </div>
    </div>
  );
}

type CardProps = {
  cur: Settings;
  save: (card: string, patch: Record<string, unknown>, after: (s: Settings) => void) => void;
  msg: Record<string, Msg>;
  pending: boolean;
  busy: string | null;
};

/* ───────── (a) switches ───────── */
const SWITCHES: { key: "games_on" | "board_on" | "music_on" | "music_break_only" | "offline_play" | "show_amounts"; label: string; hint: string }[] = [
  { key: "games_on", label: "Break games", hint: "Staff can play in their break" },
  { key: "board_on", label: "Scoreboard", hint: "Everyone sees the team's scores" },
  { key: "music_on", label: "Music", hint: "The loops you pick play for the team" },
  { key: "music_break_only", label: "Music in breaks only", hint: "Off, the music plays all day" },
  { key: "offline_play", label: "Play offline", hint: "Games keep working without a connection; the score is sent when it is back" },
  { key: "show_amounts", label: "Show amounts", hint: "Menu games show prices in rupees" },
];
type Flags = Record<(typeof SWITCHES)[number]["key"], boolean>;
const flagsOf = (s: Settings): Flags => ({ games_on: s.games_on, board_on: s.board_on, music_on: s.music_on, music_break_only: s.music_break_only, offline_play: s.offline_play, show_amounts: s.show_amounts });

function SwitchesCard({ cur, save, msg, busy, pending }: CardProps) {
  const [f, setF] = useState<Flags>(() => flagsOf(cur));
  return (
    <Card className="space-y-3" data-corner-switches-card>
      <Head icon={<ToggleLeft size={16} />} title="Switches" hint="What the team can use" />
      <div className="divide-y divide-[var(--color-separator)]">
        {SWITCHES.map((x) => (
          <label key={x.key} className="flex items-center justify-between gap-4 min-h-[56px] py-2 cursor-pointer" data-switch={x.key}>
            <span className="min-w-0"><span className="block text-sm font-semibold">{x.label}</span><span className="block footnote">{x.hint}</span></span>
            <Switch on={f[x.key]} onChange={(v) => setF((p) => ({ ...p, [x.key]: v }))} name={x.label} />
          </label>
        ))}
      </div>
      <div className="flex justify-end"><Button type="button" loading={pending && busy === "switches"} onClick={() => save("switches", f, (s) => setF(flagsOf(s)))} data-save="switches">Save switches</Button></div>
      <Note m={msg.switches ?? null} />
    </Card>
  );
}

/* ───────── (b) break time ───────── */
type Row = { id: number; days: number[]; from: string; to: string };

function BreaksCard({ cur, save, msg, busy, pending }: CardProps) {
  const seq = useRef(0);
  const toRows = (s: Settings): Row[] => s.breaks.map((b) => ({ id: ++seq.current, days: [...b.days], from: b.from, to: b.to }));
  const [mode, setMode] = useState<BreakMode>(cur.break_mode);
  const [rows, setRows] = useState<Row[]>(() => toRows(cur));
  const edit = (id: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const tick = (id: number, d: number) => setRows((r) => r.map((x) => (x.id !== id ? x : { ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort((a, b) => a - b) })));
  return (
    <Card className="space-y-4" data-corner-breaks-card>
      <Head icon={<Clock size={16} />} title="Break time" hint="When the games open. India time" />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Break time">
        <button type="button" aria-pressed={mode === "windows"} onClick={() => setMode("windows")} className={cn("chip !min-h-[44px]", mode === "windows" && "on")} data-mode="windows">Set windows</button>
        <button type="button" aria-pressed={mode === "any"} onClick={() => setMode("any")} className={cn("chip !min-h-[44px]", mode === "any" && "on")} data-mode="any">Any time</button>
      </div>
      {mode === "any" ? (
        <p className="text-sm text-[var(--color-label-2)]">The games are open all day, until each person's minutes for the day are used. Your windows are kept for when you switch back.</p>
      ) : (
        <div className="space-y-3">
          {rows.length === 0 && <p className="footnote" data-breaks-none>No window yet. Add one, or set break time to any time, before saving.</p>}
          {rows.map((r, i) => (
            <div key={r.id} className="rounded-2xl border border-[var(--color-separator)] p-3 space-y-3 min-w-0" data-break-window>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">Window {i + 1}</span>
                <button type="button" aria-label={`Remove window ${i + 1}`} onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))}
                  className="h-11 w-11 rounded-xl grid place-items-center text-[var(--color-label-2)] hover:bg-[var(--color-fill)] hover:text-[var(--color-red)]"><Trash2 size={16} /></button>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
                {DAY_NAMES.map((n, k) => (
                  <button key={n} type="button" aria-pressed={r.days.includes(k + 1)} onClick={() => tick(r.id, k + 1)}
                    className={cn("chip !min-h-[44px] !min-w-[44px] justify-center", r.days.includes(k + 1) && "on")}>{n}</button>
                ))}
              </div>
              <div className="grid gap-3 grid-cols-[repeat(2,minmax(0,1fr))]">
                <Field label="From"><input type="time" value={r.from} onChange={(e) => edit(r.id, { from: e.target.value })} className="num min-w-0" /></Field>
                <Field label="To" hint="Before From runs past midnight"><input type="time" value={r.to} onChange={(e) => edit(r.id, { to: e.target.value })} className="num min-w-0" /></Field>
              </div>
            </div>
          ))}
          <Button type="button" variant="gray" disabled={rows.length >= MAX_BREAKS}
            onClick={() => setRows((x) => [...x, { id: ++seq.current, days: [1, 2, 3, 4, 5], from: "15:00", to: "17:00" }])} data-add-window><Plus size={16} /> Add a window</Button>
          {rows.length >= MAX_BREAKS && <p className="footnote">At most {MAX_BREAKS} windows.</p>}
        </div>
      )}
      <div className="flex justify-end">
        <Button type="button" loading={pending && busy === "breaks"} data-save="breaks"
          onClick={() => save("breaks", { break_mode: mode, breaks: rows.map(({ days, from, to }) => ({ days, from, to })) }, (s) => { setMode(s.break_mode); setRows(toRows(s)); })}>Save break time</Button>
      </div>
      <Note m={msg.breaks ?? null} />
    </Card>
  );
}

/* ───────── (c) minutes ───────── */
function LimitsCard({ cur, save, msg, busy, pending }: CardProps) {
  const [daily, setDaily] = useState(String(cur.daily_minutes));
  const [lock, setLock] = useState(String(cur.lock_minutes));
  return (
    <Card className="space-y-4" data-corner-limits-card>
      <Head icon={<Timer size={16} />} title="Minutes" hint="How long each person plays, and how long new work pauses the games" />
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Field label="Minutes a day" hint={`${DAILY_MINUTES.min} to ${DAILY_MINUTES.max}, for each person`}>
          <input type="number" min={DAILY_MINUTES.min} max={DAILY_MINUTES.max} step="1" inputMode="numeric" className="num min-w-0" value={daily} onChange={(e) => setDaily(e.target.value)} data-daily />
        </Field>
        <Field label="Lock for minutes" hint={`${LOCK_MINUTES.min} to ${LOCK_MINUTES.max}, after new work comes in`}>
          <input type="number" min={LOCK_MINUTES.min} max={LOCK_MINUTES.max} step="1" inputMode="numeric" className="num min-w-0" value={lock} onChange={(e) => setLock(e.target.value)} data-lock />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="button" loading={pending && busy === "limits"} data-save="limits"
          onClick={() => save("limits", { daily_minutes: daily, lock_minutes: lock }, (s) => { setDaily(String(s.daily_minutes)); setLock(String(s.lock_minutes)); })}>Save minutes</Button>
      </div>
      <Note m={msg.limits ?? null} />
    </Card>
  );
}

/* ───────── (d) which games ───────── */
function GamesCard({ cur, save, msg, busy, pending }: CardProps) {
  const [on, setOn] = useState<GameKey[]>(cur.games);
  const toggle = (k: GameKey) => setOn((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  return (
    <Card className="space-y-4" data-corner-games-card>
      <Head icon={<Gamepad2 size={16} />} title="Games" hint="Which games the team sees. Keep at least one" />
      <div className="divide-y divide-[var(--color-separator)]">
        {GAMES.map((g) => (
          <label key={g.key} className="flex items-center gap-3 min-h-[56px] py-2 cursor-pointer" data-game-pick={g.key}>
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={on.includes(g.key)} onChange={() => toggle(g.key)} />
            <span className="min-w-0"><span className="block text-sm font-semibold">{g.label}</span><span className="block footnote">{g.hint}</span></span>
          </label>
        ))}
      </div>
      <div className="flex justify-end">
        <Button type="button" loading={pending && busy === "games"} data-save="games" onClick={() => save("games", { games: on }, (s) => setOn(s.games))}>Save games</Button>
      </div>
      <Note m={msg.games ?? null} />
    </Card>
  );
}

/* ───────── (e) the prize line ───────── */
function PrizeCard({ cur, save, msg, busy, pending }: CardProps) {
  const [prize, setPrize] = useState(cur.prize ?? "");
  return (
    <Card className="space-y-4" data-corner-prize-card>
      <Head icon={<Trophy size={16} />} title="Prize" hint="One line shown on the Board. Leave it blank for none" />
      <Field label="Prize line" hint={`${prize.trim().length} of ${PRIZE_MAX} characters`}>
        <input maxLength={PRIZE_MAX} value={prize} onChange={(e) => setPrize(e.target.value)} placeholder="Top scorer of the month takes the day off" autoComplete="off" data-prize />
      </Field>
      <div className="flex justify-end">
        <Button type="button" loading={pending && busy === "prize"} data-save="prize" onClick={() => save("prize", { prize }, (s) => setPrize(s.prize ?? ""))}>Save prize</Button>
      </div>
      <Note m={msg.prize ?? null} />
    </Card>
  );
}

/* ───────── (f) music loops ───────── */
function MusicLoopsCard({ cur, save, msg, busy, pending }: CardProps) {
  const [choices, setChoices] = useState<MusicChoice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(cur.music_loops);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const s = await getClient();
        const { data, error } = await s.rpc("corner_music");
        if (!alive) return;
        if (error) return setProblem(cornerMissing(error) ? CORNER_NEEDS_DB : error.message || "The music loops could not be loaded.");
        const m = asCornerMusic(data);
        if (!m || !m.choices) return setProblem("The music loops did not read. Try again later.");
        setChoices(m.choices);
        // a loop that is gone from Settings → TV signage can no longer be ticked
        const have = new Set(m.choices.map((c) => c.id));
        setPicked((p) => p.filter((id) => have.has(id)));
      } catch { if (alive) setProblem("The music loops could not be loaded. Check the connection."); }
    })();
    return () => { alive = false; };
  }, []);
  const full = picked.length >= MAX_MUSIC_LOOPS;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_MUSIC_LOOPS ? p : [...p, id]));
  return (
    <Card className="space-y-4" data-corner-music-card>
      <Head icon={<Music2 size={16} />} title="Music loops" hint={`Tick the loops the team hears, up to ${MAX_MUSIC_LOOPS}. They are listed in the order you tick them`} />
      {problem ? (
        <p className="text-sm text-[var(--color-red)]" role="alert" data-music-problem>{problem}</p>
      ) : choices === null ? (
        <div className="shimmer h-24 rounded-2xl" aria-busy="true" />
      ) : choices.length === 0 ? (
        <p className="text-sm text-[var(--color-label-2)]" data-music-none>
          No music loops yet. Make one in <Link href="/settings/signage" className="inline-flex items-center min-h-11 font-semibold text-[var(--color-tint)] underline">Settings → TV signage → Music</Link>.
        </p>
      ) : (
        <div className="divide-y divide-[var(--color-separator)]">
          {choices.map((c) => {
            const at = picked.indexOf(c.id);
            return (
              <label key={c.id} className={cn("flex items-center gap-3 min-h-[56px] py-2 cursor-pointer", at < 0 && full && "opacity-50 cursor-not-allowed")} data-music-pick={c.id}>
                <input type="checkbox" className="h-5 w-5 shrink-0" checked={at >= 0} disabled={at < 0 && full} onChange={() => toggle(c.id)} />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold truncate">{c.name}</span><span className="block footnote">{`${c.songs} ${c.songs === 1 ? "song" : "songs"}`}</span></span>
                {at >= 0 && <span className="num h-7 min-w-7 px-2 rounded-full bg-[var(--color-fill)] grid place-items-center text-[12.5px] font-semibold" data-music-order>{at + 1}</span>}
              </label>
            );
          })}
        </div>
      )}
      {full && <p className="footnote">At most {MAX_MUSIC_LOOPS} loops.</p>}
      <p className="footnote" data-licence-line>Play only music you are allowed to play in public.</p>
      <div className="flex justify-end">
        <Button type="button" disabled={choices === null} loading={pending && busy === "music"} data-save="music"
          onClick={() => save("music", { music_loops: picked }, (s) => setPicked(s.music_loops))}>Save music loops</Button>
      </div>
      <Note m={msg.music ?? null} />
    </Card>
  );
}
