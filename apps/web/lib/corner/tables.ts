/**
 * An open Carrom table, as `corner_match_list()` (0236) answers it. Moved here from `carromLive.ts` (look, T4) so the Games tab can read
 * the list without pulling the physics into the Corner page's chunk; `carromLive.ts` re-exports both, so the live game and its tests
 * are unchanged. Pure.
 */

/** An open table, from `corner_match_list()`. */
export type TableRow = { match: string; name: string; createdAt: string; mine: boolean };

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function asTables(v: unknown): TableRow[] {
  if (!Array.isArray(v)) return [];
  const out: TableRow[] = [];
  for (const x of v) {
    const o = obj(x);
    if (!o || typeof o.match !== "string") continue;
    out.push({
      match: o.match, name: typeof o.name === "string" && o.name.trim() ? o.name.trim() : "A colleague",
      createdAt: typeof o.created_at === "string" ? o.created_at : "", mine: o.mine === true,
    });
  }
  return out;
}
