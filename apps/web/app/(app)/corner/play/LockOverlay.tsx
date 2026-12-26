"use client";
import Link from "next/link";
import { BellRing, ChefHat, HandPlatter, ShoppingBag, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import type { LockKind } from "@/lib/corner";
import { GameButton, Sheet, gameButtonClass } from "./hud";
import s from "./Game.module.css";

const ICON: Record<LockKind, LucideIcon> = { kot: ChefHat, ready: BellRing, call: HandPlatter, online: ShoppingBag };
const WORDS: Record<LockKind, string> = {
  kot: "New kitchen ticket.",
  ready: "Food is ready to serve.",
  call: "A table is calling.",
  online: "New online order.",
};
const OPEN: Record<LockKind, { href: string; label: string }> = {
  kot: { href: "/kitchen", label: "Open the kitchen" },
  ready: { href: "/orders", label: "Open orders" },
  call: { href: "/orders", label: "Open orders" },
  online: { href: "/online-orders", label: "Open online orders" },
};

/**
 * Covers the stage when new work comes in during a round (a dark sheet over the dimmed game, under the bar):
 * what came in, that the round is not counted, and one tap to the screen that has it. `kind` is null when the server (not this
 * device) found the work. `onLeave` closes the game first.
 */
export function LockOverlay({ kind, onBack, onLeave }: { kind: LockKind | null; onBack: () => void; onLeave: () => void }) {
  const Icon = kind ? ICON[kind] : BellRing;
  const open = kind ? OPEN[kind] : { href: "/orders", label: "Open orders" };
  return (
    <div className={cn(s.scrim, s.lockScrim)} role="alertdialog" aria-live="assertive" aria-label="New work came in" data-lock-overlay={kind ?? "work"}>
      <Sheet>
        <span className={s.disc} aria-hidden><Icon size={27} /></span>
        <h2 className={s.title}>{kind ? WORDS[kind] : "New work came in."}</h2>
        <p className={s.text}>This round is not counted.</p>
        <div className={s.acts}>
          <GameButton tone="quiet" onClick={onBack} data-lock-back>Back to games</GameButton>
          <Link href={open.href} onClick={onLeave} className={gameButtonClass("copper")} data-lock-open>{open.label}</Link>
        </div>
      </Sheet>
    </div>
  );
}
