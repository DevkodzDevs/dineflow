/* What the till's address says for a table (2026-12-27, the owner): its name — `/orders/new?table=T3` — not its id, a long
   string nobody can read. The id is still written when two tables of the property share a name (it is the only way to say
   which), and still read: a link, bookmark or device copy made before this change keeps opening the same table. */

type T = { id: string; name: string };

const key = (s: string) => s.trim().toLowerCase();

/** The `table=` value for a table: its name when no other table has it, else its id. */
export function tableParam(id: string, tables: readonly T[]): string {
  const t = tables.find((x) => x.id === id);
  // not in the list (a device copy older than the table), no name, or a name another table shares: the id, which is never wrong
  if (!t || !t.name.trim() || tables.filter((x) => key(x.name) === key(t.name)).length !== 1) return id;
  return encodeURIComponent(t.name.trim()).replace(/%20/g, "+");
}

/** The table a `table=` value means: an id as before, or a name only one table has. Anything else is no table. */
export function tableFromParam(p: string | null | undefined, tables: readonly T[]): string | null {
  if (!p) return null;
  if (tables.some((x) => x.id === p)) return p;
  const same = tables.filter((x) => key(x.name) === key(p));
  return same.length === 1 ? same[0].id : null;
}
