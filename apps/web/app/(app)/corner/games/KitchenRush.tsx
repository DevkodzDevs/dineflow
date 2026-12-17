"use client";

/**
 * Kitchen Rush — a three-minute service with this property's own dishes (rules: `lib/corner/kitchenRush.ts`).
 * Tickets drop onto the rail; tap a dish then the ticket that needs it, or a ticket then its dishes. A DOM game: everything
 * moves by transform/opacity, every word is real text (so Tamil/Hindi keep working), changing numbers are `translate="no"`.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Flame, Heart } from "lucide-react";
import type { CornerDish } from "@/lib/corner";
import { buzz, sfx, type GameProps } from "@/lib/corner/kit";
import { cornerPhoto, warmPhotos } from "@/lib/corner/photos";
import {
  LIVES, MAX_RAIL, MIN_DISHES, MULTS, SERVICE_S,
  advance, createService, endStats, finalScore, multLevel, serve,
  type Ev, type Service, type Ticket,
} from "@/lib/corner/kitchenRush";

const TICK_MS = 100;
const ACCENTS = ["--color-tint", "--color-orange", "--color-blue", "--color-violet", "--color-cyan", "--color-green"] as const;
const accentOf = (id: string) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return ACCENTS[h % ACCENTS.length]; };
const clock = (s: number) => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };

const CSS = `
@keyframes kr-drop { from { opacity: 0; transform: translateY(-18px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes kr-pop { 0% { opacity: 0; transform: translateY(8px) scale(.8); } 15% { opacity: 1; transform: translateY(0) scale(1.1); } 100% { opacity: 0; transform: translateY(-46px) scale(1); } }
@keyframes kr-flame { 0%, 100% { transform: scale(1) rotate(-3deg); } 50% { transform: scale(1.18) rotate(3deg); } }
.kr-drop { animation: kr-drop .26s ease-out both; }
.kr-pop { animation: kr-pop .95s ease-out both; }
.kr-flame { animation: kr-flame .7s ease-in-out infinite; }
.kr-root[data-paused="true"] * { animation-play-state: paused !important; transition: none !important; }
.kr-press:active { transform: scale(.96); }
@media (prefers-reduced-motion: reduce) {
  .kr-drop, .kr-pop, .kr-flame { animation: none !important; }
  .kr-pop { opacity: 1; }
  .kr-press:active { transform: none; }
}
`;

type Pop = { id: number; text: string; tone: "good" | "bad"; left: number };

export default function KitchenRush(props: GameProps) {
  const dishes = useMemo(() => {
    const seen = new Set<string>();
    return props.menu.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
    // the menu is read once per round: a late change must not reshuffle a service in flight
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (dishes.length < MIN_DISHES) return <NeedsDishes onClose={() => props.onEnd({ score: 0, stats: {} })} />;
  return <Rush {...props} menu={dishes} />;
}

function NeedsDishes({ onClose }: { onClose: () => void }) {
  return (
    <div data-game-root="kitchen_rush" className="flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-base" style={{ color: "var(--color-label)" }}>Needs at least 6 dishes on the menu.</p>
      <button type="button" onClick={onClose} className="min-h-[44px] min-w-[120px] rounded-xl px-5 font-semibold"
        style={{ background: "var(--color-tint)", color: "var(--color-on-tint)" }}>Close</button>
    </div>
  );
}

function Rush(props: GameProps) {
  const ids = useMemo(() => props.menu.map((d) => d.id), [props.menu]);
  const byId = useMemo(() => new Map(props.menu.map((d) => [d.id, d])), [props.menu]);
  const svc = useRef<Service | null>(null);
  if (!svc.current) svc.current = createService(props.seed, ids, Math.min(SERVICE_S, Math.max(30, props.allowS)));
  const s = svc.current;

  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [selDish, setSelDish] = useState<string | null>(null);
  const [selTicket, setSelTicket] = useState<number | null>(null);
  const [pops, setPops] = useState<Pop[]>([]);
  const [finished, setFinished] = useState(false);

  const latest = useRef(props);
  latest.current = props;
  const ended = useRef(false);
  const reported = useRef(-1);
  const popId = useRef(1);
  const timers = useRef<number[]>([]);
  const railEl = useRef<HTMLDivElement | null>(null);
  const reduce = useRef(false);

  useEffect(() => {
    reduce.current = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    void warmPhotos(latest.current.menu);
    const pending = timers.current;
    return () => { for (const t of pending) window.clearTimeout(t); };
  }, []);

  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    const sv = svc.current!;
    setFinished(true);
    sfx("bad");
    latest.current.onEnd({ score: finalScore(sv.score, sv.t), stats: endStats(sv) });
  }, []);

  const addPop = useCallback((text: string, tone: Pop["tone"]) => {
    const id = popId.current++;
    setPops((p) => [...p.slice(-4), { id, text, tone, left: 22 + ((id * 37) % 56) }]);
    timers.current.push(window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 950));
  }, []);

  const shake = useCallback(() => {
    const el = railEl.current;
    if (!el || reduce.current || typeof el.animate !== "function") return;
    el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }], { duration: 260 });
  }, []);

  /** Sound, vibration, floating points and the header score for what the engine just did. */
  const react = useCallback((evs: Ev[]) => {
    const sv = svc.current!;
    for (const e of evs) {
      if (e.k === "done") { sfx(e.level >= 2 ? "great" : "good"); addPop(`+${e.points}`, "good"); }
      else if (e.k === "dish") sfx("tap");
      else if (e.k === "wrong") { sfx("bad"); buzz(28); shake(); addPop("Wrong dish", "bad"); }
      else if (e.k === "expire") { sfx("bad"); buzz(28); shake(); addPop("Too slow", "bad"); }
    }
    if (sv.score !== reported.current) { reported.current = sv.score; latest.current.onScore(sv.score); }
    bump();
    if (sv.over) finish();
  }, [addPop, finish, shake]);

  // the clock: 10 ticks a second of play time; a paused round does not move
  useEffect(() => {
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      if (latest.current.paused || ended.current) return;
      react(advance(svc.current!, dt));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [react]);

  useEffect(() => { if (props.timeUp) finish(); }, [props.timeUp, finish]);

  // a selection that points at a ticket that is gone (finished or expired) counts as none
  const activeTicket = selTicket !== null && s.rail.some((t) => t.id === selTicket) ? selTicket : null;

  const give = (ticket: number, dish: string) => {
    if (latest.current.paused || ended.current) return;
    const evs = serve(s, ticket, dish);
    const bad = evs.some((e) => e.k === "wrong");
    const done = evs.some((e) => e.k === "done");
    setSelDish(null);
    if (bad || done) setSelTicket(null);
    react(evs);
  };

  const tapDish = (id: string) => {
    if (props.paused || ended.current) return;
    if (activeTicket !== null) { give(activeTicket, id); return; }
    sfx("tap");
    setSelDish((d) => (d === id ? null : id));
  };
  const tapTicket = (t: Ticket) => {
    if (props.paused || ended.current) return;
    if (selDish) { give(t.id, selDish); return; }
    sfx("tap");
    setSelTicket((x) => (x === t.id ? null : t.id));
  };

  const level = multLevel(s.streak);
  const mult = MULTS[level];
  const slots: (Ticket | null)[] = Array.from({ length: MAX_RAIL }, (_, i) => s.rail[i] ?? null);

  return (
    <div data-game-root="kitchen_rush" data-lives={s.lives} data-mult={mult} data-paused={props.paused ? "true" : "false"}
      className="kr-root relative flex h-full min-h-0 w-full flex-col gap-2 p-2 select-none sm:gap-3 sm:p-3" style={{ touchAction: "manipulation" }}>
      <style>{CSS}</style>

      <div className="flex min-h-[36px] items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="img" aria-label={`Lives left: ${s.lives}`}>
          {Array.from({ length: LIVES }, (_, i) => (
            <Heart key={i} size={22} aria-hidden style={{ color: "var(--color-red)", opacity: i < s.lives ? 1 : 0.22, fill: i < s.lives ? "var(--color-red)" : "none" }} />
          ))}
        </div>
        <div className="flex items-center gap-1.5 rounded-full px-3 py-1" style={{ background: level ? "var(--color-fill)" : "transparent", color: level ? "var(--color-orange)" : "var(--color-label-2)" }}>
          <Flame size={20} aria-hidden className={level >= 2 ? "kr-flame" : ""} style={{ opacity: level ? 1 : 0.35 }} />
          <span translate="no" className="text-sm font-bold tabular-nums">×{mult}</span>
        </div>
        <div className="flex items-baseline gap-3">
          <span translate="no" className="text-lg font-bold tabular-nums" style={{ color: "var(--color-label)" }}>{s.score}</span>
          <span translate="no" className="text-sm tabular-nums" style={{ color: "var(--color-label-2)" }}>{clock(s.duration - s.t)}</span>
        </div>
      </div>

      <div ref={railEl} className="grid flex-none gap-2" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        {slots.map((t, i) => t
          ? <TicketCard key={t.id} t={t} byId={byId} selected={activeTicket === t.id} armed={!!selDish || activeTicket === t.id} onTap={() => tapTicket(t)} />
          : <div key={`empty${i}`} className="min-h-[132px] rounded-xl border border-dashed" style={{ borderColor: "var(--color-separator)", opacity: 0.6 }} aria-hidden />)}
      </div>

      <div className="relative min-h-0 flex-1" aria-live="polite">
        <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-4 text-center text-sm" style={{ color: "var(--color-label-2)" }}>
          {finished ? "Service over" : selDish ? "Now tap the ticket that needs it." : activeTicket !== null ? "Now tap its dishes." : "Tap a dish, then the ticket that needs it."}
        </p>
        {pops.map((p) => (
          <span key={p.id} translate="no" className="kr-pop pointer-events-none absolute bottom-2 text-xl font-extrabold"
            style={{ left: `${p.left}%`, color: p.tone === "good" ? "var(--color-green)" : "var(--color-red)" }}>{p.text}</span>
        ))}
      </div>

      <div className="grid flex-none gap-2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
        {s.pass.map((id) => {
          const d = byId.get(id);
          return d ? <DishTile key={id} dish={d} selected={selDish === id} onTap={() => tapDish(id)} /> : null;
        })}
      </div>
    </div>
  );
}

function TicketCard({ t, byId, selected, armed, onTap }: { t: Ticket; byId: Map<string, CornerDish>; selected: boolean; armed: boolean; onTap: () => void }) {
  const frac = Math.max(0, Math.min(1, t.left / t.ttl));
  const bar = frac > 0.4 ? "var(--color-green)" : frac > 0.2 ? "var(--color-orange)" : "var(--color-red)";
  return (
    <button type="button" data-ticket={t.id} onClick={onTap} aria-pressed={selected}
      className="kr-drop kr-press flex min-h-[132px] min-w-0 flex-col gap-1 rounded-xl border p-1.5 text-left sm:p-2"
      style={{
        background: "var(--color-card)", borderColor: selected ? "var(--color-tint)" : "var(--color-separator)",
        boxShadow: selected ? "0 0 0 2px var(--color-tint)" : armed ? "0 0 0 1px var(--color-label-3)" : "none",
        transition: "box-shadow 120ms, border-color 120ms",
      }}>
      <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full" style={{ background: "var(--color-fill)" }}>
        <span className="block h-full w-full origin-left rounded-full" style={{ background: bar, transform: `scaleX(${frac})`, transition: "transform 120ms linear" }} />
      </span>
      <span className="flex min-h-0 flex-1 flex-col gap-0.5">
        {t.items.map((it, i) => (
          <span key={i} className="block min-w-0 truncate text-[11px] leading-tight sm:text-xs"
            style={{ color: it.done ? "var(--color-label-3)" : "var(--color-label)", textDecoration: it.done ? "line-through" : "none", opacity: it.done ? 0.6 : 1 }}>
            {byId.get(it.d)?.name ?? ""}
          </span>
        ))}
      </span>
    </button>
  );
}

function DishTile({ dish, selected, onTap }: { dish: CornerDish; selected: boolean; onTap: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let live = true;
    setBroken(false);
    if (!dish.photo) { setSrc(null); return; }
    void cornerPhoto(dish.photo).then((u) => { if (live) setSrc(u); }).catch(() => { if (live) setSrc(null); });
    return () => { live = false; };
  }, [dish.photo]);
  const accent = accentOf(dish.id);
  return (
    <button type="button" data-dish={dish.id} onClick={onTap} aria-pressed={selected}
      className="kr-press flex min-h-[84px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border p-1.5 sm:min-h-[96px]"
      style={{
        background: "var(--color-card)", borderColor: selected ? "var(--color-tint)" : "var(--color-separator)",
        boxShadow: selected ? "0 0 0 2px var(--color-tint)" : "none", transform: selected ? "translateY(-3px)" : undefined,
        transition: "box-shadow 120ms, border-color 120ms, transform 120ms",
      }}>
      {src && !broken
        // eslint-disable-next-line @next/next/no-img-element -- a kept thumbnail (object URL) or a small network one; next/image cannot take a blob
        ? <img src={src} alt="" width={56} height={56} draggable={false} decoding="async" onError={() => setBroken(true)}
            className="h-12 w-12 flex-none rounded-full object-cover sm:h-14 sm:w-14" />
        : <span aria-hidden className="flex h-12 w-12 flex-none items-center justify-center rounded-full text-lg font-bold sm:h-14 sm:w-14"
            style={{ background: `color-mix(in srgb, var(${accent}) 28%, var(--color-card))`, color: "var(--color-label)", border: `2px solid var(${accent})` }}>
            {Array.from(dish.name.trim())[0]?.toUpperCase() ?? ""}
          </span>}
      <span className="line-clamp-2 w-full break-words text-center text-[11px] leading-tight sm:text-xs" style={{ color: "var(--color-label)" }}>{dish.name}</span>
    </button>
  );
}
