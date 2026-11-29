/**
 * Manual billing (0198, the owner 2026-11-27: "a small hotel needs to bill by hand — the owner chooses and enables it").
 * The owner's switch (`restaurants.manual_billing`, Settings → Tax & billing) and the people who may type a price. The
 * database checks both again on every typed line (`_manual_line`); this only decides what the screens offer.
 */
export const MANUAL_ROLES = ["owner", "manager", "cashier"] as const;

export const manualAllowed = (restaurant: { manual_billing?: boolean | null } | null | undefined, role: string | null | undefined) =>
  restaurant?.manual_billing === true && !!role && (MANUAL_ROLES as readonly string[]).includes(role);

/** One line of a manual bill as the screen holds it: price and quantity as typed, so a half-typed "12." stays on screen. */
export type ManualRow = { key: string; name: string; qty: string; price: string; note?: string };

/** What a row is worth, or null while it is not a whole line yet. Prices are rounded to the paisa, as the database does. */
export function rowValue(r: ManualRow): { name: string; qty: number; price: number; amount: number } | null {
  const name = r.name.trim().replace(/\s+/g, " ");
  const qty = Number(r.qty), price = Math.round(Number(r.price) * 100) / 100;
  if (!name || !Number.isInteger(qty) || qty < 1 || qty > 999 || !Number.isFinite(price) || price <= 0 || price > 100000) return null;
  return { name, qty, price, amount: Math.round(price * qty * 100) / 100 };
}

/** The first thing wrong with a row that has been started, in the database's words — or null. A blank row is not wrong. */
export function rowProblem(r: ManualRow): string | null {
  const started = r.name.trim() || r.price.trim();
  if (!started) return null;
  if (!r.name.trim()) return "Give the item a name";
  if (r.name.trim().length > 80) return "An item name is at most 80 letters";
  const qty = Number(r.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) return "A quantity is between 1 and 999";
  const price = Number(r.price);
  if (!r.price.trim() || !Number.isFinite(price) || price <= 0) return `Give ${r.name.trim()} a price above ₹0`;
  if (price > 100000) return "A typed price is at most ₹1,00,000 a unit";
  return null;
}
