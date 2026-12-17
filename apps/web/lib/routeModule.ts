/**
 * First path segment → the module that opens it; anything not listed is open to every signed-in person (e.g. /membership).
 * The (app) layout locks a page by it, and a screen that links to another section asks it first, so it never offers a
 * door that opens only until the next reload (2026-12-17: the demo's Control room linked to Online orders and Room status,
 * which the demo does not have — a click showed the screen, a reload sent the visitor back with "isn't switched on").
 */
export const ROUTE_MODULE: Record<string, string> = { dashboard: "dashboard", orders: "orders", tables: "orders", "online-orders": "online-orders", kitchen: "kitchen", billing: "billing", invoices: "invoices", menu: "menu", inventory: "inventory", scan: "scan", tomorrow: "tomorrow", frontdesk: "frontdesk", rooms: "rooms", housekeeping: "housekeeping", guests: "guests", facilities: "facilities", reservations: "reservations", pulse: "pulse", channels: "channels", labour: "labour", proof: "proof", neighbours: "neighbours", reports: "reports", staff: "staff", settings: "settings", tax: "tax" };

/** The module a path needs, or undefined when the path is open to everyone. */
export const moduleOf = (path: string): string | undefined => ROUTE_MODULE[path.split(/[/?#]/)[1] ?? ""];

/** Whether someone holding `mods` can open `path`. */
export const opensFor = (mods: readonly string[], path: string): boolean => { const k = moduleOf(path); return !k || mods.includes(k); };
