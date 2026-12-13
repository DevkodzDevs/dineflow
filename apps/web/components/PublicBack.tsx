"use client";
import { useEffect, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { cn } from "./ui";
import { backKeyClass, backChevronClass } from "./shell/backKey";
import { goBack, planBack, readBackFacts } from "@/lib/backTarget";

/**
 * A Back key for the pages that sit outside the app's shell (/get, /book/<slug>; 2026-12-13, the owner: "back button missing").
 * The look is the app's own round key (shell/backKey.ts). Where it goes is lib/backTarget.ts: the step behind when that is
 * this site's own, else `fallback` — and with no fallback and nothing behind, the key is not drawn at all.
 *
 * With a fallback it is a real link, so it works before the page has hydrated and without JavaScript; with JavaScript a
 * click steps back through the history instead, so the page behind keeps its scroll.
 */
export function PublicBack({ fallback, useTrail = false, tone = "bar", label = "Back", className }: {
  /** where to go when there is no history from this site; null = draw nothing in that case */
  fallback: string | null;
  /** may the app's own trail of screens (BackButton's) say where the visitor came from? only for a page a signed-in person opens from inside the app */
  useTrail?: boolean;
  tone?: "bar" | "dark";
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [show, setShow] = useState(fallback !== null);
  useEffect(() => { setShow(fallback !== null || planBack(readBackFacts(null, useTrail)).kind !== "none"); }, [fallback, useTrail]);
  if (!show) return null;
  const click = (e: MouseEvent) => {
    const plan = planBack(readBackFacts(fallback, useTrail));
    if (plan.kind === "none") return;
    e.preventDefault();
    goBack(plan, (href) => router.push(href));
  };
  return (
    <a href={fallback ?? "#"} onClick={click} aria-label={label} title={label} data-public-back
      className={cn(backKeyClass(tone), "pointer-coarse:h-11 pointer-coarse:w-11", className)}>
      <ChevronLeft size={19} strokeWidth={2.6} aria-hidden className={backChevronClass} />
    </a>
  );
}
