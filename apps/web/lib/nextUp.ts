/**
 * What to do now (0257, 2026-12-27) — the waiter card on Orders and the kitchen card on Kitchen. The screens already show everything;
 * the card names the one thing to do first. These are the rules, with no screen in them, so they can be tested. The app only
 * says: every line has one button, and a person presses it. Nothing to do = an empty list = no card.
 */
const mins = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));

/* ── the waiter ─────────────────────────────────────────────────────────────────────────────────────────────────────────── */
/** `orders_floor().next` — null while the add-on is off. `by` is who took the order. */
export type FloorNext = { ready: { kot: string; order: string; table_id: string; by: string | null; at: string; what: string | null }[]; seated: Record<string, string> } | null;
export type WaiterItem = { key: string; kind: "ready" | "bill" | "waiter" | "water" | "qr" | "seat"; table: string; name: string; mins: number; what?: string; ids: string[] };
/** a party that sat down gets this long with the menu before the card says anything */
export const SEAT_MIN = 5;
/** hot food first, then a guest who asked, then a guest who has not been asked; each minute of waiting counts one */
const WEIGHT: Record<WaiterItem["kind"], number> = { ready: 6, bill: 5, waiter: 5, qr: 4, water: 3, seat: -SEAT_MIN };

export function waiterNext(p: { next: FloorNext | undefined; tables: { id: string; name: string }[]; calls: { id: string; table_id: string; kind: "waiter" | "bill" | "water"; created_at: string }[];
  qr: { id: string; table_id: string; created_at: string }[]; busy: Set<string>; me: string; all: boolean; done?: Record<string, true>; now: number }): WaiterItem[] {
  if (!p.next) return [];
  const nameOf = new Map(p.tables.map((t) => [t.id, t.name])); const out = new Map<string, WaiterItem>();
  const add = (kind: WaiterItem["kind"], table: string, at: string, id: string, what?: string | null) => {
    const name = nameOf.get(table); if (!name || p.done?.[id]) return;
    const key = `${kind}:${table}`; const x = out.get(key);
    if (!x) out.set(key, { key, kind, table, name, mins: mins(at, p.now), what: what ?? undefined, ids: [id] });
    else { x.ids.push(id); x.mins = Math.max(x.mins, mins(at, p.now)); if (what) x.what = x.what ? `${x.what}, ${what}` : what; }
  };
  // food goes to whoever took the order, as the ready bubble does; an order no one's name is on (a QR order) is everybody's
  p.next.ready.filter((r) => p.all || !r.by || r.by === p.me).forEach((r) => add("ready", r.table_id, r.at, r.kot, r.what));
  p.calls.forEach((c) => add(c.kind, c.table_id, c.created_at, c.id));
  p.qr.forEach((q) => add("qr", q.table_id, q.created_at, q.id));
  for (const [t, at] of Object.entries(p.next.seated)) if (!p.busy.has(t) && mins(at, p.now) >= SEAT_MIN) add("seat", t, at, `seat:${t}:${at}`);
  const list = [...out.values()];
  // a table that calls or orders from its QR is not also "no order yet"
  const spoke = new Set(list.filter((x) => x.kind !== "seat").map((x) => x.table));
  return list.filter((x) => x.kind !== "seat" || !spoke.has(x.table)).sort((a, b) => WEIGHT[b.kind] + b.mins - (WEIGHT[a.kind] + a.mins) || a.name.localeCompare(b.name));
}

/* ── the kitchen ────────────────────────────────────────────────────────────────────────────────────────────────────────── */
/** `kitchen_board().next` — null while the add-on is off. `mins`: line id → minutes; `started`: ticket id → when it was started. */
export type BoardNext = { mins: Record<string, number>; started: Record<string, string>; learn: boolean } | null;
export type CookLine = { id: string; name: string; qty: number; status: string; asks?: boolean };
export type CookTicket = { id: string; where: string; status: string; created_at: string; asks?: boolean; lines: CookLine[]; /** the lines this screen's station makes */ mine: CookLine[] };
export type CookItem =
  | { key: string; kind: "now"; where: string; dish: string; other: string; left: number; jobs: { kot: string; ids: string[] }[] }
  | { key: string; kind: "late"; where: string; mins: number; kot: string }
  | { key: string; kind: "together"; dish: string; qty: number; where: string[]; asks: number; jobs: { kot: string; ids: string[] }[] }
  | { key: string; kind: "first"; where: string; dish: string; rest: number; jobs: { kot: string; ids: string[] }[] };
/** dishes this close in time are simply started together */
export const GAP_MIN = 5;
/** a dish nobody has a time for */
const GUESS = 10;
/** the same dish waiting on this many tickets is one pan */
export const PAN = 3;
const names = (ls: CookLine[]) => [...new Set(ls.map((l) => l.name))].join(", ");

export function kitchenNext(p: { next: BoardNext | undefined; tickets: CookTicket[]; warnAt: number; now: number }): CookItem[] {
  if (!p.next) return [];
  const { mins: known, started } = p.next; const time = (l: CookLine) => Number(known[l.id] ?? GUESS);
  const now: CookItem[] = [], late: CookItem[] = [], first: CookItem[] = []; const waits = new Set<string>();
  for (const k of p.tickets) {
    const todo = k.lines.filter((l) => l.status === "pending"), on = k.lines.filter((l) => l.status === "preparing");
    if (k.status === "preparing" && todo.length) {
      /* part of the ticket is on the fire (Start on the card, or another station's half): each waiting dish starts when what is
         cooking has just that dish's time left, so the table's plates are ready together */
      const slow = on.length ? on.reduce((a, b) => (time(b) > time(a) ? b : a)) : null;
      const left = slow && started[k.id] ? Math.max(0, Math.ceil(time(slow) - (p.now - new Date(started[k.id]).getTime()) / 60000)) : 0;
      const due = todo.filter((l) => left <= time(l)); todo.filter((l) => !due.includes(l)).forEach((l) => waits.add(l.id));
      const mine = due.filter((l) => k.mine.some((m) => m.id === l.id));
      if (mine.length) { mine.forEach((l) => waits.add(l.id)); now.push({ key: `now:${k.id}:${mine.map((l) => l.id).join()}`, kind: "now", where: k.where, dish: names(mine), other: slow?.name ?? "", left, jobs: [{ kot: k.id, ids: mine.map((l) => l.id) }] }); }
    } else if (k.status === "pending" && todo.length) {
      const age = mins(k.created_at, p.now);
      if (age >= p.warnAt) { k.lines.forEach((l) => waits.add(l.id)); if (k.mine.length) late.push({ key: `late:${k.id}`, kind: "late", where: k.where, mins: age, kot: k.id }); continue; }
      const top = Math.max(...todo.map(time)); const head = todo.filter((l) => top - time(l) < GAP_MIN), rest = todo.filter((l) => !head.includes(l));
      if (!rest.length) continue;
      rest.forEach((l) => waits.add(l.id));
      const mine = head.filter((l) => k.mine.some((m) => m.id === l.id));
      // only with times that are known: a guess must not hold a dish back
      if (mine.length && head.every((l) => l.id in known)) first.push({ key: `first:${k.id}`, kind: "first", where: k.where, dish: names(mine), rest: Math.round(top - Math.max(...rest.map(time))), jobs: [{ kot: k.id, ids: mine.map((l) => l.id) }] });
    }
  }
  const pans = new Map<string, { k: CookTicket; l: CookLine }[]>();
  for (const k of p.tickets) if (k.status === "pending" || k.status === "preparing") for (const l of k.mine) if (l.status === "pending" && !waits.has(l.id)) pans.set(l.name, [...(pans.get(l.name) ?? []), { k, l }]);
  const together: CookItem[] = [];
  for (const [dish, xs] of pans) {
    const kots = [...new Set(xs.map((x) => x.k))]; if (kots.length < PAN) continue;
    together.push({ key: `pan:${dish}:${kots.map((k) => k.id).join()}`, kind: "together", dish, qty: xs.reduce((s, x) => s + x.l.qty, 0), where: kots.map((k) => k.where), asks: xs.filter((x) => x.l.asks || x.k.asks).length,
      jobs: kots.map((k) => ({ kot: k.id, ids: xs.filter((x) => x.k === k).map((x) => x.l.id) })) });
  }
  const size = (x: CookItem) => (x.kind === "together" ? x.qty : 0), age = (x: CookItem) => (x.kind === "late" ? x.mins : 0);
  return [...now, ...late.sort((a, b) => age(b) - age(a)), ...together.sort((a, b) => size(b) - size(a)), ...first];
}

/* ── the till: the table's last round, and a guest's usual ──────────────────────────────────────────────────────────────── */
export type HadLine = { menu_item_id: string | null; variant_id: string | null; qty: number; status: string; kot_id?: string | null; created_at: string };
export type Again = { id: string; variant_id: string | null; qty: number; drink: boolean };
/** What the table had, one line per dish and size, drinks first, the newest first. `qty` is the last round's, not the whole evening's. */
export function sameAgain(had: HadLine[], isDrink: (menuItemId: string) => boolean): Again[] {
  const by = new Map<string, Again & { at: string; kot: string | null }>();
  for (const l of [...had].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    if (!l.menu_item_id || l.status === "cancelled") continue;
    const key = `${l.menu_item_id}|${l.variant_id ?? ""}`; const x = by.get(key);
    if (!x) by.set(key, { id: l.menu_item_id, variant_id: l.variant_id, qty: l.qty, drink: isDrink(l.menu_item_id), at: l.created_at, kot: l.kot_id ?? null });
    else if (x.kot && x.kot === l.kot_id) x.qty += l.qty;
  }
  return [...by.values()].sort((a, b) => Number(b.drink) - Number(a.drink) || b.at.localeCompare(a.at)).map(({ id, variant_id, qty, drink }) => ({ id, variant_id, qty, drink }));
}
