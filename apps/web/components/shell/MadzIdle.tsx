"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Flip } from "@/components/ui/flip";
import s from "./MadzIdle.module.css";

/**
 * Madz's own idle screen (2026-12-24, the owner on the courtyard that was here first: "not good — a decent background, based on
 * our application"). So it is DineFlow itself, at rest: the app's flip clock, and a gently curved wall of five glass panels for
 * what the app runs, with one line of light going from the order to the bill and each panel waking as it passes. A property
 * with rooms gets Rooms and Cleaning where a restaurant gets Tables and Stock. No figures, names or amounts: a guest may see this
 * screen, and nobody should take a drawing for today's numbers.
 *
 * Plain elements in the theme's own colours (all four themes), only transform and opacity move, still under reduced motion.
 * Every size is in container units, so the same thing is the tile in My profile (`still`). The robot is not drawn here: it walks
 * in front, on its own layer (PetRobot.tsx). Loaded only when this screen is chosen (IdleScreen.tsx).
 */
const N = (n: number) => Array.from({ length: n }, (_, i) => i);
const at = (i: number, extra?: CSSProperties) => ({ "--n": i, ...extra }) as CSSProperties;

const Orders = () => <div className={s.rows}>{[72, 54, 84, 46].map((w, i) => <span key={i} className={s.row}><i className={s.dot} /><b className={s.bar} style={{ width: `${w}%` }} /><em className={s.tick} style={at(i)} /></span>)}</div>;
const TABLES = "f e f b e f e c f".split(" ");
const Tables = () => <div className={s.floorplan}>{TABLES.map((k, i) => <span key={i} className={s.table} data-k={k} data-round={i % 2 === 1 || undefined} />)}</div>;
const ROOMS = "e f e e c f e f b e f e".split(" ");
const Rooms = () => <div className={s.keys}>{ROOMS.map((k, i) => <span key={i} className={s.key} data-k={k} />)}</div>;
const Kitchen = () => <div className={s.tickets}>{[0, 1].map((t) => <span key={t} className={s.ticket}><b className={s.ink} style={{ width: "46%" }} />{[78, 60, 70].slice(t).map((w) => <i key={w} className={s.ink} style={{ width: `${w}%` }} />)}<em className={s.track}><em className={s.fill} style={at(t)} /></em></span>)}</div>;
const Stock = () => <div className={s.levels}>{[82, 58, 91, 34, 66].map((w, i) => <span key={i} className={s.level}><i className={s.fill} style={at(i, { width: `${w}%` })} /></span>)}</div>;
const Cleaning = () => <div className={s.rows}>{[60, 78, 50, 68].map((w, i) => <span key={i} className={s.row}><em className={s.tick} style={at(i)} /><b className={s.bar} style={{ width: `${w}%` }} /></span>)}</div>;
const Bill = () => <div className={s.receipt}><b className={s.ink} style={{ width: "44%", margin: "0 auto .5em" }} />{N(4).map((i) => <span key={i} className={s.sum}><i className={s.ink} style={{ width: `${[52, 40, 58, 34][i]}%` }} /><i className={s.ink} style={{ width: "18%" }} /></span>)}<span className={s.total}><i className={s.ink} /><i className={s.ink} /></span><em className={s.paid}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.6 4.6L19 7.5" /></svg></em></div>;

type Panel = { label: string; hue: string; icon: string; art: ReactNode };
const P: Record<"orders" | "tables" | "rooms" | "kitchen" | "stock" | "cleaning" | "bills", Panel> = {
  orders: { label: "Orders", hue: "var(--color-blue)", icon: "M9 4h6v3H9zM7 5.5H5.5V20h13V5.5H17M9 12h6M9 16h4", art: <Orders /> },
  tables: { label: "Tables", hue: "var(--color-cyan)", icon: "M3 9h18M5 9l-1 11M19 9l1 11M12 9v11M8 20h8", art: <Tables /> },
  rooms: { label: "Rooms", hue: "var(--color-cyan)", icon: "M3 19v-6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6M3 17h18M7 10V6h10v4", art: <Rooms /> },
  kitchen: { label: "Kitchen", hue: "var(--color-orange)", icon: "M7 20h10M7 16h10V12.6a4 4 0 0 0-1.6-7.4 4.2 4.2 0 0 0-6.8 0A4 4 0 0 0 7 12.6Z", art: <Kitchen /> },
  stock: { label: "Stock", hue: "var(--color-violet)", icon: "m4 7 8-4 8 4-8 4-8-4Zm0 5 8 4 8-4M4 17l8 4 8-4", art: <Stock /> },
  cleaning: { label: "Cleaning", hue: "var(--color-violet)", icon: "M12 3v4M12 17v4M3 12h4M17 12h4M6.5 6.5 9 9M15 15l2.5 2.5M17.5 6.5 15 9M9 15l-2.5 2.5", art: <Cleaning /> },
  bills: { label: "Bills", hue: "var(--color-green)", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6", art: <Bill /> },
};
const SETS = { eat: [P.orders, P.tables, P.kitchen, P.stock, P.bills], stay: [P.rooms, P.orders, P.kitchen, P.cleaning, P.bills] };

/** The time in India on the app's flip tiles, the day under it. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(id); }, []);
  const [h, m] = now.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
  const tile = "clamp(72px, min(15cqh, 24cqw), 168px)";
  return (
    <div className={s.clock} data-madz-clock>
      <div className={s.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the app's own mark, as on the sign-in page */}
        <img src="/mark.png" alt="" className="mark-board" draggable={false} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/mark-ink.png" alt="" className="mark-paper" draggable={false} />
        <span>DineFlow</span>
      </div>
      <div className={s.time}><Flip value={h % 12 || 12} tile={tile} quiet /><Flip value={m} tile={tile} quiet /></div>
      <div className={s.day}>{now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" })}</div>
    </div>
  );
}

export function MadzIdle({ stay = false, still = false }: { stay?: boolean; still?: boolean }) {
  return (
    <div className={s.scene} data-still={still || undefined} data-madz-wall={stay ? "stay" : "eat"} aria-hidden>
      <div className={s.room}>
        <div className={s.light} />
        <div className={s.ground} />
        <div className={s.wall}>
          <span className={s.thread}><span className={s.pulse} /></span>
          {SETS[stay ? "stay" : "eat"].map((p, k) => (
            <div key={p.label} className={s.panel} style={{ "--hue": p.hue, "--k": k, "--i": k - 2, "--z": (k - 2) ** 2 } as CSSProperties}>
              <span className={s.lit} /><span className={s.shine} />
              <div className={s.head}><span className={s.icon}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={p.icon} /></svg></span>{p.label}</div>
              {p.art}
            </div>
          ))}
        </div>
        {!still && <Clock />}
      </div>
    </div>
  );
}
