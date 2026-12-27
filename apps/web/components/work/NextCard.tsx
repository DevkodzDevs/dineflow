"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";

/**
 * What to do now (0257) — one slim line above the floor or the board: where, what, one button. The rules are in lib/nextUp.ts.
 * More to do = a small +n that opens the rest under it; nothing to do = nothing is drawn. It never acts by itself.
 */
export type NextRow = { key: string; tile: ReactNode; Icon: LucideIcon; hue: string; title: ReactNode; sub?: ReactNode; label: string; onClick?: () => void; href?: string; data: string };

export function NextCard({ rows, name }: { rows: NextRow[]; name: string }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  const more = rows.length - 1; const shown = open ? rows.slice(0, 5) : rows.slice(0, 1);
  return (
    <section className="next-card mb-4" aria-label={name} data-next-card={rows.length}>
      {shown.map((r, i) => (
        <div key={r.key} className="next-row" style={{ ["--hue" as string]: `var(${r.hue})` }} data-next={r.data}>
          <span className="next-tile"><r.Icon size={15} strokeWidth={2.4} aria-hidden /><b className="font-display num">{r.tile}</b></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15.5px] font-extrabold leading-tight text-[var(--color-label)] line-clamp-2" data-next-title>{r.title}</span>
            {r.sub && <span className="block mt-0.5 text-[12.5px] font-semibold text-[var(--color-label-2)] truncate num" data-next-sub>{r.sub}</span>}
          </span>
          {i === 0 && more > 0 && <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? "Show less" : `${more} more to do`} className="next-more num" data-next-more>
            {!open && <span>+{more}</span>}<ChevronDown size={15} aria-hidden className={cn("transition-transform", open && "rotate-180")} /></button>}
          {r.href ? <Link href={r.href} className="next-go" data-next-go>{r.label}</Link> : <button type="button" onClick={r.onClick} className="next-go" data-next-go>{r.label}</button>}
        </div>
      ))}
    </section>
  );
}
