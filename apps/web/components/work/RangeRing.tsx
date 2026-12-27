import { Building2 } from "lucide-react";
import { cn } from "@/components/ui";

/**
 * The work area as a picture (0256): the property in the middle, the area as a ring round it, and the person as a dot at their
 * distance. A drawing, not a map — nothing is loaded for it, and it works with no internet. The dot moves by `transform` only.
 */
export function RangeRing({ radius, distance = null, size = 148, className }: { radius: number; distance?: number | null; size?: number; className?: string }) {
  const half = size / 2, edge = half - 9;
  // with a person: the ring stays, and the dot's way out is squeezed so that 30 km is still on the picture. Alone: the ring grows with the radius
  const ring = distance == null ? half * (0.42 + 0.5 * Math.sqrt(Math.min(radius, 2000) / 2000)) : half * 0.42;
  const inside = distance != null && distance <= radius;
  const out = distance == null ? 0 : inside ? 20 + (ring - 28) * (distance / radius) : ring + 9 + (edge - ring - 9) * (1 - 1 / (1 + (distance - radius) / radius));
  const at = out * Math.SQRT1_2;
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }} aria-hidden data-range-ring={inside ? "in" : distance == null ? "" : "out"}>
      <span className="absolute left-1/2 top-1/2 rounded-full border-[1.5px] border-dashed border-[color-mix(in_srgb,var(--color-green)_65%,transparent)] bg-[color-mix(in_srgb,var(--color-green)_12%,transparent)] transition-[width,height] duration-300 motion-reduce:transition-none"
        style={{ width: ring * 2, height: ring * 2, transform: "translate(-50%,-50%)" }} />
      <span className="absolute left-1/2 top-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[var(--color-green)] text-[var(--color-on-tint)]"><Building2 size={17} /></span>
      {distance != null && <span className="absolute left-1/2 top-1/2 -ml-2 -mt-2 h-4 w-4 transition-transform duration-700 ease-out motion-reduce:transition-none" style={{ transform: `translate(${at.toFixed(1)}px,${(-at).toFixed(1)}px)` }}>
        <span className={cn("absolute inset-0 rounded-full border-[3px] border-[var(--color-bg-2)]", inside ? "bg-[var(--color-green)]" : "bg-[var(--color-orange)]")} />
      </span>}
    </div>
  );
}
