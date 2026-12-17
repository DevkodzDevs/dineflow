import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/components/ui";
import s from "./Game.module.css";

/**
 * The games' kit (look, T3): the pieces every game screen is made of — a button, a number chip, the title pill, a paper card, a big
 * outlined word and a speech bubble. All colour is `var(--g-*)` from `Game.module.css`, set by the frame's `worldVars()`, so none of
 * it follows the app theme. Words are always DOM text (never in the art). Safe in the page chunk: it imports no art.
 */

export type ButtonTone = "gold" | "white" | "soft" | "dark";
export type ButtonSize = "md" | "lg" | "icon";

const TONE: Record<ButtonTone, string> = { gold: s.btnGold, white: s.btnWhite, soft: s.btnSoft, dark: s.btnDark };

/** The button's class, for something that is not a `<button>` (a Next `<Link>` that must look like one). */
export const gameButtonClass = (tone: ButtonTone = "gold", size: ButtonSize = "md", extra?: string): string =>
  cn(s.btn, TONE[tone], size === "lg" && s.btnLg, size === "icon" && s.btnIcon, extra);

/** A chunky button: 44 px tall at least, a 5 px bottom shadow, a gold, white, soft or dark face. `loading` shows a spinner and sets `aria-busy`. */
export function GameButton({ tone = "gold", size = "md", block, loading, className, children, type = "button", disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: ButtonTone;
  size?: ButtonSize;
  /** Full width. */
  block?: boolean;
  loading?: boolean;
}) {
  return (
    <button type={type} className={cn(gameButtonClass(tone, size), block && s.btnBlock, className)} disabled={disabled || loading} aria-busy={loading ? true : undefined} {...rest}>
      {loading && <Loader2 size={20} className={cn("animate-spin", s.spin)} aria-hidden />}
      {children}
    </button>
  );
}

/**
 * A number chip: a small-caps label over a big number. White by default, `gold` for the target. `value` is the live number, so it carries
 * `translate="no"`; `valueAttrs` puts a hook on it (`data-frame-score`). `danger` turns the number red (the clock's last ten seconds).
 */
export function Chip({ label, value, tone = "white", danger, valueAttrs, className }: {
  label: string;
  value: ReactNode;
  tone?: "white" | "gold";
  danger?: boolean;
  valueAttrs?: Record<`data-${string}`, string | true>;
  className?: string;
}) {
  return (
    <div className={cn(s.chip, tone === "gold" && s.chipGold, danger && s.chipDanger, className)}>
      <span className={s.chipLabel}>{label}</span>
      <b className={s.chipValue} translate="no" {...valueAttrs}>{value}</b>
    </div>
  );
}

/** The dark title pill: a coloured disc with the game's icon, then its name. `compact` drops the words on a phone (the HUD is short of room mid-round). */
export function Pill({ icon, disc, compact, heading, children, className }: {
  icon?: ReactNode;
  /** The disc's colour, as a CSS value (a `var(--g-*)`). */
  disc?: string;
  compact?: boolean;
  /** Render the words as the dialog's `<h2>`. */
  heading?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(s.pill, compact && s.pillCompact, !children && s.pillNoText, className)}>
      {icon && <span className={s.disc} style={disc ? { ["--g-disc" as string]: disc } : undefined}>{icon}</span>}
      {children && (heading ? <h2 className={s.pillText}>{children}</h2> : <span className={s.pillText}>{children}</span>)}
    </div>
  );
}

/** A small tag beside the title (Practice, Live). */
export function Tag({ live, children, ...rest }: HTMLAttributes<HTMLSpanElement> & { live?: boolean }) {
  return <span className={cn(s.tag, live && s.tagLive)} {...rest}>{children}</span>;
}

/** A white card with ink text: the Ready, Not now, result and lock screens. `mascot` peeks over its top edge. */
export function PaperCard({ children, mascot, className, ...rest }: HTMLAttributes<HTMLDivElement> & { mascot?: ReactNode }) {
  return (
    <div className={cn(s.paper, className)} {...rest}>
      {mascot && <div className={s.mascot} aria-hidden>{mascot}</div>}
      <div className={s.stack}>{children}</div>
    </div>
  );
}

/** A big word with a thick dark outline, drawn with `text-shadow` (not a text stroke). Position it with a class or style. */
export function BigWord({ children, tone = "white", className, style }: { children: ReactNode; tone?: "white" | "gold"; className?: string; style?: CSSProperties }) {
  return <div className={cn(s.big, tone === "gold" && s.bigGold, className)} style={style}>{children}</div>;
}

/** A speech bubble with a tail at the bottom left (or right). */
export function Bubble({ children, right, className, style }: { children: ReactNode; right?: boolean; className?: string; style?: CSSProperties }) {
  return <div className={cn(s.bubble, right && s.bubbleRight, className)} style={style}>{children}</div>;
}
