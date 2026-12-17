"use client";
import Link from "next/link";
import { BellRing, ChefHat, HandPlatter, ShoppingBag, type LucideIcon } from "lucide-react";
import type { LockKind } from "@/lib/corner";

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
 * Covers the stage when new work comes in during a round: what came in, that the round is not counted, and one tap to the
 * screen that has it. `kind` is null when the server (not this device) found the work. `onLeave` closes the game first.
 */
export function LockOverlay({ kind, onBack, onLeave }: { kind: LockKind | null; onBack: () => void; onLeave: () => void }) {
  const Icon = kind ? ICON[kind] : BellRing;
  const open = kind ? OPEN[kind] : { href: "/orders", label: "Open orders" };
  return (
    <div className="absolute inset-0 z-20 grid place-items-center p-6 bg-[color-mix(in_srgb,var(--color-bg)_88%,transparent)] backdrop-blur-sm" role="alertdialog" aria-live="assertive" aria-label="New work came in" data-lock-overlay={kind ?? "work"}>
      <div className="w-full max-w-[22rem] min-w-0 text-center space-y-4">
        <span className="mx-auto h-16 w-16 rounded-2xl grid place-items-center bg-[var(--color-orange-2)] text-[var(--color-orange)]"><Icon size={30} aria-hidden /></span>
        <div className="space-y-1">
          <h2 className="text-xl font-semibold break-words">{kind ? WORDS[kind] : "New work came in."}</h2>
          <p className="text-sm text-[var(--color-label-2)]">This round is not counted.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Link href={open.href} onClick={onLeave} className="btn btn-filled !min-h-[44px] w-full inline-flex items-center justify-center" data-lock-open>{open.label}</Link>
          <button type="button" onClick={onBack} className="btn btn-gray !min-h-[44px] w-full" data-lock-back>Back to games</button>
        </div>
      </div>
    </div>
  );
}
