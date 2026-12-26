import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/components/ui";
import { sceneUrl, type Scene } from "@/lib/corner/art/pictures";
import s from "./Game.module.css";

/**
 * The games' kit (look, 2026-12-26): a copper button, the bar's numbers and its ring clock, and the dark sheet every message sits on. All colour is
 * `var(--g-*)`, set on the scope root by `worldVars()`, so none of it follows the app theme. Words are always DOM text.
 */

export type ButtonTone = "copper" | "quiet" | "icon";

const TONE: Record<ButtonTone, string> = { copper: s.btnCopper, quiet: s.btnQuiet, icon: s.btnIcon };

/** The button's class, for something that is not a `<button>` (a Next `<Link>` that must look like one). */
export const gameButtonClass = (tone: ButtonTone = "copper", extra?: string): string => cn(s.btn, TONE[tone], extra);

/** 44 px tall at least. `loading` shows a spinner and sets `aria-busy`. */
export function GameButton({ tone = "copper", loading, className, children, type = "button", disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: ButtonTone; loading?: boolean }) {
  return (
    <button type={type} className={gameButtonClass(tone, className)} disabled={disabled || loading} aria-busy={loading ? true : undefined} {...rest}>
      {loading && <Loader2 size={20} className={cn("animate-spin", s.spin)} aria-hidden />}
      {children}
    </button>
  );
}

/** A number on the bar: a quiet label over it. `valueAttrs` puts a hook on the number (`data-frame-score`). */
export function Stat({ label, value, end, labelAttrs, valueAttrs }: {
  label: string;
  value: ReactNode;
  /** Right of the clock: the words start at the left. */
  end?: boolean;
  labelAttrs?: Record<`data-${string}`, string | true>;
  valueAttrs?: Record<`data-${string}`, string | true>;
}) {
  return (
    <div className={cn(s.stat, end && s.statEnd)}>
      <span className={s.statLabel} {...labelAttrs}>{label}</span>
      <b className={s.statValue} translate="no" {...valueAttrs}>{value}</b>
    </div>
  );
}

/** The round's clock: a ring that empties, the time in it. `low` for its last ten seconds. */
export function RingClock({ text, left, low }: { text: string; /** 0–1. */ left: number; low: boolean }) {
  return (
    <div className={cn(s.clock, low && s.clockLow)}>
      <svg viewBox="0 0 64 64" aria-hidden><circle cx="32" cy="32" r="28" /><circle cx="32" cy="32" r="28" pathLength={100} strokeDasharray={`${Math.max(0, Math.min(1, left)) * 100} 100`} /></svg>
      <b translate="no" data-frame-time>{text}</b>
    </div>
  );
}

/** The dark card of a message: Ready, the result, the lock. `picture` is a photo across its top. */
export function Sheet({ children, picture, className, ...rest }: HTMLAttributes<HTMLDivElement> & { picture?: Scene }) {
  return (
    <div className={cn(s.sheet, className)} {...rest}>
      {/* eslint-disable-next-line @next/next/no-img-element -- our own render, already webp at the right size */}
      {picture && <img src={sceneUrl(picture)} alt="" width={880} height={1100} draggable={false} className={cn(s.sheetPicture, s[`at_${picture}`])} />}
      <div className={s.stack}>{children}</div>
    </div>
  );
}
