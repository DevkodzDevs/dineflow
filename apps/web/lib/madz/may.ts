import type { Role } from "@dineflow/shared";
import { endFor, freshFor, myDayFor, rowsFor, subLinksFor } from "@/components/shell/sections";

/** Every screen this person's own menu reaches: Madz opens these and no others (each page still asks for itself). */
export function mayOpen(p: { modules: string[]; role: Role; dept: string | null; grants?: string[] | null; features?: readonly string[] | null }): string[] {
  const rows = [...rowsFor(p.modules, p.role, p.grants, p.features), ...freshFor(p.role, p.dept, p.features)], day = myDayFor(p.role);
  return [...new Set([...rows, ...endFor(p.role, p.features), ...(day ? [day] : [])].flatMap((r) => [r.href, ...subLinksFor(r, rows, p).map((s) => s.href)]))];
}
