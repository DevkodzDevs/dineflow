"use client";

/**
 * Kitchen Rush — a three-minute service with this property's own dishes (rules: `lib/corner/kitchenRush.ts`).
 * Paper tickets drop onto the steel rail; tap a plate then the ticket that needs it, or a ticket then its plates. A DOM game over a photograph of
 * the pass (look, 2026-12-26): each plate is china with the property's own photo in it. A ticket keeps its place on the rail until it leaves.
 * Everything moves by transform/opacity, every word is real text (so Tamil/Hindi keep working), changing numbers are `translate="no"`.
 * Score, clock and tickets served are on the frame's bar; lives, the hint and the combo sit over the plates.
 */
import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Check, Heart } from "lucide-react";
import type { CornerDish } from "@/lib/corner";
import { buzz, sfx, type GameProps } from "@/lib/corner/kit";
import { warmPhotos } from "@/lib/corner/photos";
import {
  LIVES, MAX_RAIL, MIN_DISHES, MULTS, SERVICE_S,
  advance, createService, endStats, finalScore, multLevel, serve,
  type Ev, type Service, type Ticket,
} from "@/lib/corner/kitchenRush";
import { DishPlate, DishThumb } from "../play/DishPlate";
import { GameButton, Sheet } from "../play/hud";
import g from "../play/Game.module.css";
import m from "./KitchenRush.module.css";

const TICK_MS = 100;
/** A ticket that is served or late stays this long under its stamp (the length of its CSS animation). */
const LEAVE_MS = 780;
const POP_MS = 950;

/** What the ticket's header says: a table, or a parcel — flavour only, decided by the ticket's number. */
const labelOf = (id: number) => (id % 4 === 0 ? "Parcel" : `Table ${((id * 7) % 12) + 1}`);

type Pop = { id: number; text: string; tone: "good" | "bad" };
type Leaving = { t: Ticket; slot: number; ok: boolean };

/**
 * A finger acts the moment it lands (the ticket sways and the plates move: a click could miss). The click that follows is ignored; one that comes
 * alone — Enter, a screen reader — has `detail` 0 and acts.
 */
const press = (act: () => void) => ({
  onPointerDown: (e: RPointerEvent) => { if (e.button === 0) act(); },
  onClick: (e: { detail: number }) => { if (e.detail === 0) act(); },
});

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
    <div data-game-root="kitchen_rush" className={g.scrim}>
      <Sheet picture="kitchen">
        <p className={g.strong}>Needs at least 6 dishes on the menu.</p>
        <div className={g.acts}><GameButton onClick={onClose}>Close</GameButton></div>
      </Sheet>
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
  const [leaving, setLeaving] = useState<Leaving[]>([]);

  const latest = useRef(props);
  latest.current = props;
  const ended = useRef(false);
  const reported = useRef(-1);
  const popId = useRef(1);
  const timers = useRef<number[]>([]);
  const rootEl = useRef<HTMLDivElement | null>(null);
  /** Which of the rail's places each ticket hangs in: it never moves when another leaves. */
  const place = useRef(new Map<number, { slot: number; t: Ticket }>());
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
    setPops((p) => [...p.slice(-1), { id, text, tone }]);
    timers.current.push(window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), POP_MS));
  }, []);

  /** A short shake of the ticket that was given the wrong plate. */
  const shake = useCallback((ticket: number) => {
    const el = rootEl.current?.querySelector(`[data-ticket="${ticket}"]`);
    if (!el || reduce.current || typeof el.animate !== "function") return;
    el.animate([{ transform: "translateX(-8px)" }, { transform: "translateX(7px)" }, { transform: "translateX(-4px)" }, { transform: "none" }], { duration: 280 });
  }, []);

  /** Take a ticket off its place and let it go under a stamp. */
  const leave = useCallback((ticket: number, ok: boolean) => {
    const was = place.current.get(ticket);
    if (!was) return;
    place.current.delete(ticket);
    setLeaving((l) => [...l.filter((x) => x.slot !== was.slot), { ...was, ok }]);
    timers.current.push(window.setTimeout(() => setLeaving((l) => l.filter((x) => x.t.id !== ticket)), LEAVE_MS));
  }, []);

  /** Sound, vibration, floating points and the header score for what the engine just did. */
  const react = useCallback((evs: Ev[]) => {
    const sv = svc.current!;
    for (const e of evs) {
      if (e.k === "done") { sfx("great"); addPop(`+${e.points}`, "good"); leave(e.ticket, true); }
      else if (e.k === "dish") sfx("good");
      else if (e.k === "wrong") { sfx("bad"); buzz(28); shake(e.ticket); addPop("Not on this ticket", "bad"); }
      else if (e.k === "expire") { sfx("bad"); buzz(28); addPop("Ticket missed", "bad"); leave(e.ticket, false); }
      else if (e.k === "spawn") sfx("click");
    }
    if (evs.length) latest.current.onStat?.(String(sv.stats.tickets));
    if (sv.score !== reported.current) { reported.current = sv.score; latest.current.onScore(sv.score); }
    bump();
    if (sv.over) finish();
  }, [addPop, finish, leave, shake]);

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

  /** The plate flies to its ticket: a copy, moved by transform, gone when it lands. */
  const fly = (ticket: number, dish: string) => {
    const root = rootEl.current;
    const plate = root?.querySelector(`[data-dish="${CSS.escape(dish)}"] [data-plate]`), to = root?.querySelector(`[data-ticket="${ticket}"]`);
    if (!root || !plate || !to || reduce.current || typeof plate.animate !== "function") return;
    const a = plate.getBoundingClientRect(), b = to.getBoundingClientRect();
    const f = plate.cloneNode(true) as HTMLElement;
    f.classList.add(m.fly);
    Object.assign(f.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px` });
    root.append(f);
    const x = b.left + b.width / 2 - a.left - a.width / 2, y = b.top + b.height / 2 - a.top - a.height / 2;
    const gone = () => f.remove();
    const an = f.animate([{ transform: "none" }, { transform: `translate(${x * 0.6}px, ${y * 0.75 - 26}px) scale(.72)`, offset: 0.6 }, { transform: `translate(${x}px, ${y}px) scale(.24)`, opacity: 0.2 }], { duration: 300, easing: "cubic-bezier(.4,.1,.5,1)" });
    an.onfinish = gone; an.oncancel = gone;
  };

  const give = (ticket: number, dish: string) => {
    if (latest.current.paused || ended.current) return;
    if (s.rail.find((t) => t.id === ticket)?.items.some((it) => !it.done && it.d === dish)) fly(ticket, dish);
    const evs = serve(s, ticket, dish);
    const bad = evs.some((e) => e.k === "wrong");
    const done = evs.some((e) => e.k === "done");
    setSelDish(null);
    if (bad || done) setSelTicket(null);
    react(evs);
  };

  const activeTicketRef = useRef<number | null>(null);
  activeTicketRef.current = activeTicket;
  const giveRef = useRef(give);
  giveRef.current = give;

  const tapDish = useCallback((id: string) => {
    if (latest.current.paused || ended.current) return;
    if (activeTicketRef.current !== null) { giveRef.current(activeTicketRef.current, id); return; }
    sfx("tap");
    setSelDish((d) => (d === id ? null : id));
  }, []);
  const tapTicket = (t: Ticket) => {
    if (props.paused || ended.current) return;
    if (selDish) { give(t.id, selDish); return; }
    sfx("tap");
    setSelTicket((x) => (x === t.id ? null : t.id));
  };

  const level = multLevel(s.streak);
  const mult = MULTS[level];
  // a new ticket takes the first free place; one still leaving gives its place up only when there is no other
  const slots: (Ticket | null)[] = Array.from({ length: MAX_RAIL }, () => null);
  for (const { slot, t } of place.current.values()) slots[slot] = t;
  for (const t of s.rail) {
    if (place.current.has(t.id)) continue;
    let slot = slots.findIndex((x, i) => !x && !leaving.some((l) => l.slot === i));
    if (slot < 0) slot = slots.findIndex((x) => !x);
    if (slot < 0) continue;
    slots[slot] = t;
    place.current.set(t.id, { slot, t });
  }
  const hint = finished ? "Service over" : selDish ? "Now tap its ticket" : activeTicket !== null ? "Now tap its plates" : "Tap a plate";

  return (
    <div ref={rootEl} data-game-root="kitchen_rush" data-lives={s.lives} data-mult={mult} data-paused={props.paused ? "true" : "false"} className={m.root}>
      <div className={m.rail}>
        {slots.map((t, i) => {
          const gone = leaving.find((l) => l.slot === i);
          return (
            <div key={i} className={m.slot}>
              {t ? <TicketCard key={t.id} t={t} byId={byId} selected={activeTicket === t.id} onTap={() => tapTicket(t)} />
                : gone ? <TicketCard key={gone.t.id} t={gone.t} byId={byId} stamp={gone.ok ? "Served" : "Too late"} /> : null}
            </div>
          );
        })}
      </div>

      <div className={m.info}>
        <div className={m.lives} role="img" aria-label={`Lives left: ${s.lives}`}>
          {Array.from({ length: LIVES }, (_, i) => <Heart key={i} className={`${m.heart} ${i < s.lives ? "" : m.heartLost}`} fill="currentColor" strokeWidth={0} aria-hidden />)}
        </div>
        <div className={m.tip} aria-live="polite">{hint}</div>
        <div className={`${m.combo} ${level ? m.comboHot : ""}`} role="img" aria-label={`Combo ×${mult}`} translate="no">×{mult}</div>
      </div>

      <div className={m.pass}>
        {s.pass.map((id) => {
          const d = byId.get(id);
          return d ? <PlateTile key={id} id={d.id} name={d.name} veg={d.veg} photo={d.photo} selected={selDish === id} onTap={tapDish} /> : null;
        })}
      </div>

      <div className={m.pops} aria-hidden>
        {pops.map((p) => <span key={p.id} className={`${m.pop} ${p.tone === "bad" ? m.popBad : ""}`} translate={p.tone === "good" ? "no" : undefined}>{p.text}</span>)}
      </div>
    </div>
  );
}

const PlateTile = memo(function PlateTile({ id, name, veg, photo, selected, onTap }: { id: string; name: string; veg: boolean; photo: string | null; selected: boolean; onTap: (id: string) => void }) {
  return (
    <button type="button" data-dish={id} {...press(() => onTap(id))} aria-pressed={selected} className={`${m.dish} ${selected ? m.dishOn : ""}`}>
      <span className={m.plate}><DishPlate name={name} veg={veg} photo={photo} view="tilt" /></span>
      <span className={m.name}>{name}</span>
    </button>
  );
});

/** A paper ticket on the rail. With a `stamp` it is on its way out: no more taps. */
function TicketCard({ t, byId, selected, stamp, onTap }: { t: Ticket; byId: Map<string, CornerDish>; selected?: boolean; stamp?: "Served" | "Too late"; onTap?: () => void }) {
  const frac = Math.max(0, Math.min(1, t.left / t.ttl));
  const late = frac <= 0.2, soon = !late && frac <= 0.4;
  return (
    <button type="button" data-ticket={stamp ? undefined : t.id} data-leaving={stamp ? t.id : undefined} {...(onTap && !stamp ? press(onTap) : {})} disabled={!!stamp} aria-pressed={!!selected}
      className={`${m.ticket} ${selected ? m.ticketOn : ""} ${stamp ? (stamp === "Served" ? m.served : m.late) : late ? m.hurry : ""}`}>
      <span className={m.head}><b>{labelOf(t.id)}</b><span translate="no">#{100 + t.id}</span></span>
      <span className={m.lines}>
        {t.items.map((it, i) => {
          const d = byId.get(it.d);
          return (
            <span key={i} className={`${m.line} ${it.done ? m.lineDone : ""}`}>
              {d ? <DishThumb name={d.name} veg={d.veg} photo={d.photo} /> : null}
              <span className={m.lineName}>{d?.name ?? ""}</span>
              {it.done && <Check size={20} strokeWidth={3.4} className={m.tick} aria-label="Done" />}
            </span>
          );
        })}
      </span>
      <span aria-hidden className={m.bar}><span className={`${m.fill} ${late ? m.fillLate : soon ? m.fillSoon : ""}`} style={{ transform: `scaleX(${frac})` }} /></span>
      {stamp && <span className={`${m.stamp} ${stamp === "Served" ? "" : m.stampBad}`}>{stamp}</span>}
    </button>
  );
}
