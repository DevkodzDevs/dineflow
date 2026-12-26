"use client";

/**
 * Kitchen Rush — a three-minute service with this property's own dishes (rules: `lib/corner/kitchenRush.ts`).
 * Tickets drop onto the rail; tap a dish then the ticket that needs it, or a ticket then its dishes. A DOM game in the new look (T6):
 * a tiled kitchen, a steel rail and pass, Selvi the chef, each plate wearing the property's own photo in a coloured rim (a drawn dish when
 * there is no photo). Everything moves by transform/opacity, every word is real text (so Tamil/Hindi keep working), changing numbers are
 * `translate="no"`. Score and clock are the frame's chips; lives and the combo sit under them.
 */
import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import type { CornerDish } from "@/lib/corner";
import { buzz, sfx, type GameProps } from "@/lib/corner/kit";
import { warmPhotos } from "@/lib/corner/photos";
import { drawnDishUrl, useDishPicture } from "@/lib/corner/kitchenRushPicture";
import {
  LIVES, MAX_RAIL, MIN_DISHES, MULTS, SERVICE_S,
  advance, createService, endStats, finalScore, multLevel, serve,
  type Ev, type Service, type Ticket,
} from "@/lib/corner/kitchenRush";
import { svgDataUrl, type Piece } from "@/lib/corner/art/svg";
import { clock, flame, heart, heartLost, lamp, pot, rack, rim, RIM_COUNT, shelf, steam, tear, tile } from "@/lib/corner/art/kitchen";
import { selvi, selviBust, type Mood } from "@/lib/corner/art/people";
import { Art } from "../play/Art";
import { BigWord, Bubble, GameButton, PaperCard } from "../play/hud";
import m from "./KitchenRush.module.css";

const TICK_MS = 100;
const MOOD_MS = 900;

/** A dish keeps one rim colour for the whole service (six fixed colours; the name is always shown too). */
const rimOf = (id: string) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h % RIM_COUNT; };

/** What the ticket's header says: a table, or a parcel — flavour only, decided by the ticket's number. */
const labelOf = (id: number) => (id % 4 === 0 ? "Parcel" : `Table ${((id * 7) % 12) + 1}`);

/** A piece of art sized by its CSS class (the shared `Art` sets an inline size, which a class could not override). */
function Pic({ piece, className, style }: { piece: Piece; className?: string; style?: CSSProperties }) {
  // eslint-disable-next-line @next/next/no-img-element -- a data: URL of our own art; next/image has nothing to optimise
  return <img src={svgDataUrl(piece.svg)} alt="" aria-hidden="true" draggable={false} decoding="async" className={`${m.pic} ${className ?? ""}`} style={style} />;
}

type Pop = { id: number; text: string; tone: "good" | "bad"; left: number };

/** The things drawn once: the art is made when the game loads, not on every tick. */
const ART = {
  wall: `url("${svgDataUrl(tile().svg)}")`,
  tear: `url("${svgDataUrl(tear().svg)}")`,
  lamp: lamp(), pot: pot(), steam: steam(), shelf: shelf(), rack: rack(), clock: clock(),
  heart: heart(), heartLost: heartLost(), flame: flame(),
  rims: Array.from({ length: RIM_COUNT }, (_, i) => rim(i)),
  selvi: { idle: selvi("idle"), cheer: selvi("cheer"), oops: selvi("oops") } satisfies Record<Mood, ReturnType<typeof selvi>>,
  bust: { idle: selviBust("idle"), cheer: selviBust("cheer"), oops: selviBust("oops") } satisfies Record<Mood, ReturnType<typeof selvi>>,
};
const MOODS: readonly Mood[] = ["idle", "cheer", "oops"];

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
    <div data-game-root="kitchen_rush" className={m.center}>
      <div className={m.cardOnly}>
        <PaperCard mascot={<Art piece={ART.bust.oops} h={120} />}>
          <p style={{ margin: 0, fontFamily: "var(--g-font)", fontWeight: 800, fontSize: 20, lineHeight: 1.2, color: "var(--g-ink)" }}>Needs at least 6 dishes on the menu.</p>
          <GameButton size="lg" block onClick={onClose}>Close</GameButton>
        </PaperCard>
      </div>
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
  const [mood, setMood] = useState<Mood>("idle");

  const latest = useRef(props);
  latest.current = props;
  const ended = useRef(false);
  const reported = useRef(-1);
  const popId = useRef(1);
  const timers = useRef<number[]>([]);
  const moodTimer = useRef<number | null>(null);
  const railEl = useRef<HTMLDivElement | null>(null);
  const reduce = useRef(false);

  useEffect(() => {
    reduce.current = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    void warmPhotos(latest.current.menu);
    const pending = timers.current;
    return () => { for (const t of pending) window.clearTimeout(t); if (moodTimer.current !== null) window.clearTimeout(moodTimer.current); };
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
    setPops((p) => [...p.slice(-4), { id, text, tone, left: 12 + ((id * 37) % 50) }]);
    timers.current.push(window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 950));
  }, []);

  /** Selvi's face for a moment: a timer takes it back (never an animation event, which reduced motion would skip). */
  const feel = useCallback((to: Mood) => {
    setMood(to);
    if (moodTimer.current !== null) window.clearTimeout(moodTimer.current);
    moodTimer.current = window.setTimeout(() => { moodTimer.current = null; setMood("idle"); }, MOOD_MS);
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
      if (e.k === "done") { sfx(e.level >= 2 ? "great" : "good"); addPop(`+${e.points}`, "good"); feel("cheer"); }
      else if (e.k === "dish") sfx("tap");
      else if (e.k === "wrong") { sfx("bad"); buzz(28); shake(); addPop("Wrong dish", "bad"); feel("oops"); }
      else if (e.k === "expire") { sfx("bad"); buzz(28); shake(); addPop("Too slow", "bad"); feel("oops"); }
    }
    if (sv.score !== reported.current) { reported.current = sv.score; latest.current.onScore(sv.score); }
    bump();
    if (sv.over) finish();
  }, [addPop, feel, finish, shake]);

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
  const slots: (Ticket | null)[] = Array.from({ length: MAX_RAIL }, (_, i) => s.rail[i] ?? null);
  const hint = finished ? "Service over" : selDish ? "Now tap the ticket that needs it." : activeTicket !== null ? "Now tap its dishes." : "Tap a dish, then the ticket that needs it.";

  return (
    <div data-game-root="kitchen_rush" data-lives={s.lives} data-mult={mult} data-paused={props.paused ? "true" : "false"} className={m.root}
      style={{ ["--wall" as string]: ART.wall, ["--tear" as string]: ART.tear }}>
      <div className={m.wall} aria-hidden>
        <Pic piece={ART.lamp} className={`${m.lamp} ${m.lamp1}`} />
        <Pic piece={ART.lamp} className={`${m.lamp} ${m.lamp2}`} />
        <Pic piece={ART.lamp} className={`${m.lamp} ${m.lamp3}`} />
        <div className={m.counter} />
      </div>

      {/* Selvi, full length, at the left (landscape with room) */}
      <div className={m.chef} aria-hidden>
        <div className={m.chefBob}>
          {MOODS.map((k) => <Pic key={k} piece={ART.selvi[k]} className={`${m.mood} ${mood === k ? m.moodOn : ""}`} />)}
        </div>
        <Bubble className={`${m.chefBubble} ${m.landBubble}`}>{hint}</Bubble>
      </div>

      <div className={m.status}>
        <div className={m.lives} role="img" aria-label={`Lives left: ${s.lives}`}>
          {Array.from({ length: LIVES }, (_, i) => <Pic key={i} piece={i < s.lives ? ART.heart : ART.heartLost} className={m.heart} />)}
        </div>
        <Bubble className={m.statusHint}>{hint}</Bubble>
        <div className={`${m.combo} ${level ? m.comboHot : ""}`}>
          <span className={`${m.flame} ${level >= 2 ? m.flameWild : ""}`} style={{ opacity: level ? 1 : 0.5 }}><Pic piece={ART.flame} className={m.flameImg} /></span>
          <span>Combo</span>
          <span translate="no">×{mult}</span>
        </div>
      </div>

      <div ref={railEl} className={m.rail}>
        {slots.map((t, i) => t
          ? <TicketCard key={t.id} t={t} byId={byId} selected={activeTicket === t.id} armed={!!selDish} onTap={() => tapTicket(t)} />
          : <div key={`empty${i}`} className={m.slot} aria-hidden />)}
      </div>

      <div className={m.mid} aria-live="polite">
        <Pic piece={ART.shelf} className={`${m.deco} ${m.shelf}`} />
        <Pic piece={ART.rack} className={`${m.deco} ${m.rack}`} />
        <Pic piece={ART.clock} className={`${m.deco} ${m.clock}`} />
        <Pic piece={ART.pot} className={m.pot} />
        <Pic piece={ART.steam} className={m.steam} />
        <div className={m.hintRow}>
          <div className={m.bust} aria-hidden>
            {MOODS.map((k) => <Pic key={k} piece={ART.bust[k]} className={`${m.mood} ${mood === k ? m.moodOn : ""}`} />)}
          </div>
          <Bubble className={m.bubblePort}>{hint}</Bubble>
        </div>
        <div className={m.hintLine}><Bubble>{hint}</Bubble></div>
        <div className={m.pops} aria-hidden>
          {pops.map((p) => (
            <BigWord key={p.id} tone={p.tone === "good" ? "gold" : "white"} className={`${m.pop} ${p.tone === "bad" ? m.popBad : ""}`} style={{ left: `${p.left}%` }}><span translate="no">{p.text}</span></BigWord>
          ))}
        </div>
      </div>

      <div className={m.pass}>
        {s.pass.map((id) => {
          const d = byId.get(id);
          return d ? <PlateTile key={id} id={d.id} name={d.name} category={d.category} photo={d.photo} selected={selDish === id} onTap={tapDish} /> : null;
        })}
      </div>
    </div>
  );
}

/** One plate: the coloured rim, and the photo (or the drawn dish) in its well. */
const Plate = memo(function Plate({ id, name, category, photo, small }: { id: string; name: string; category: string | null; photo: string | null; small?: boolean }) {
  const { src, onError } = useDishPicture(photo);
  return (
    <span className={`${m.plate} ${small ? m.plateSm : ""}`} aria-hidden>
      <Pic piece={ART.rims[rimOf(id)]} className={m.rim} />
      {src
        // eslint-disable-next-line @next/next/no-img-element -- a kept thumbnail (object URL) or a small network one; next/image cannot take a blob
        ? <img src={src} alt="" draggable={false} decoding="async" onError={onError} className={m.well} />
        // eslint-disable-next-line @next/next/no-img-element -- our own drawn dish (a data: URL)
        : <img src={drawnDishUrl(name, category)} alt="" draggable={false} decoding="async" className={m.drawn} />}
    </span>
  );
});

const PlateTile = memo(function PlateTile({ id, name, category, photo, selected, onTap }: { id: string; name: string; category: string | null; photo: string | null; selected: boolean; onTap: (id: string) => void }) {
  return (
    <button type="button" data-dish={id} onClick={() => onTap(id)} aria-pressed={selected} className={`${m.tile} ${selected ? m.tileOn : ""}`}>
      <Plate id={id} name={name} category={category} photo={photo} />
      <span className={m.tileName}>{name}</span>
    </button>
  );
});

function TicketCard({ t, byId, selected, armed, onTap }: { t: Ticket; byId: Map<string, CornerDish>; selected: boolean; armed: boolean; onTap: () => void }) {
  const frac = Math.max(0, Math.min(1, t.left / t.ttl));
  const fill = frac > 0.4 ? "" : frac > 0.2 ? m.barMid : m.barLow;
  return (
    <button type="button" data-ticket={t.id} onClick={onTap} aria-pressed={selected}
      className={`${m.ticket} ${selected ? m.ticketOn : armed ? m.ticketArmed : ""}`}>
      <span className={m.tHead}><span>{labelOf(t.id)}</span><span className={m.tNo} translate="no">#{t.id}</span></span>
      <span className={m.tLines}>
        {t.items.map((it, i) => {
          const d = byId.get(it.d);
          return (
            <span key={i} className={`${m.line} ${it.done ? m.lineDone : ""}`}>
              {d ? <Plate id={d.id} name={d.name} category={d.category} photo={d.photo} small /> : null}
              <span className={m.lineName}>{d?.name ?? ""}</span>
              {it.done && <Check size={16} strokeWidth={3.5} className={m.tick} aria-label="Done" />}
            </span>
          );
        })}
      </span>
      <span aria-hidden className={m.bar}><span className={`${m.barFill} ${fill}`} style={{ transform: `scaleX(${frac})` }} /></span>
    </button>
  );
}
