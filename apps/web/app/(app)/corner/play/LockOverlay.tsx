"use client";
import Link from "next/link";
import { BellRing, ChefHat, HandPlatter, ShoppingBag, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import type { LockKind } from "@/lib/corner";
import { GameButton, PaperCard, gameButtonClass } from "./hud";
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
 * Covers the stage when new work comes in during a round (look, T3: a paper card on a dark scrim over the world, under the HUD):
 * what came in, that the round is not counted, and one tap to the screen that has it. `kind` is null when the server (not this
 * device) found the work. `onLeave` closes the game first.
 */
export function LockOverlay({ kind, onBack, onLeave }: { kind: LockKind | null; onBack: () => void; onLeave: () => void }) {
  const Icon = kind ? ICON[kind] : BellRing;
  const open = kind ? OPEN[kind] : { href: "/orders", label: "Open orders" };
  return (
    <div className={cn(s.scrim, s.lockScrim)} role="alertdialog" aria-live="assertive" aria-label="New work came in" data-lock-overlay={kind ?? "work"}>
      <PaperCard>
        <span className={s.iconDisc}><Icon size={30} aria-hidden /></span>
        <div className="space-y-1">
          <h2 className={cn(s.cardTitle, "break-words")}>{kind ? WORDS[kind] : "New work came in."}</h2>
          <p className={s.cardText}>This round is not counted.</p>
        </div>
        <Link href={open.href} onClick={onLeave} className={gameButtonClass("gold", "lg", s.btnBlock)} data-lock-open>{open.label}</Link>
        <GameButton tone="soft" size="lg" block onClick={onBack} data-lock-back>Back to games</GameButton>
      </PaperCard>
    </div>
  );
}
