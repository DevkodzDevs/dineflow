import { featureForPath, hasFeature } from "@dineflow/shared";

/**
 * First path segment → the module that opens it; anything not listed is open to every signed-in person (e.g. /membership).
 * The (app) layout locks a page by it, and a screen that links to another section asks it first, so it never offers a
 * door that opens only until the next reload (2026-12-17: the demo's Control room linked to Online orders and Room status,
 * which the demo does not have — a click showed the screen, a reload sent the visitor back with "isn't switched on").
 */
export const ROUTE_MODULE: Record<string, string> = { dashboard: "dashboard", orders: "orders", tables: "orders", "online-orders": "online-orders", kitchen: "kitchen", billing: "billing", invoices: "invoices", menu: "menu", inventory: "inventory", scan: "scan", tomorrow: "tomorrow", frontdesk: "frontdesk", rooms: "rooms", customers: "customers", housekeeping: "housekeeping", guests: "guests", facilities: "facilities", reservations: "reservations", pulse: "pulse", channels: "channels", labour: "labour", proof: "proof", neighbours: "neighbours", reports: "reports", staff: "staff", settings: "settings", tax: "tax" };

/** The module a path needs, or undefined when the path is open to everyone. */
export const moduleOf = (path: string): string | undefined => ROUTE_MODULE[path.split(/[/?#]/)[1] ?? ""];

/** Whether someone holding `mods` can open `path`. */
export const opensFor = (mods: readonly string[], path: string): boolean => { const k = moduleOf(path); return !k || mods.includes(k); };

/** What the (app) layout knows about this person, enough to say where a path they may not open sends them. */
export type GateCtx = { mods: readonly string[]; home: string; reports: boolean; connections: boolean; features: readonly string[] | null | undefined };

/**
 * Where a path sends this person instead, or null when they may open it — the one rule for the layout (a full load) and
 * ModuleGate (a click inside the app, which the layout does not see: it is not drawn again on a soft navigation, so a
 * locked section used to open until the next reload — 2026-12-17). A locked module and the owner-only screens go home with
 * a note; a switched-off add-on the same, except Cleaning and Work records, which fall back to Work.
 */
export function gateFor(path: string, g: GateCtx): string | null {
  const seg = path.split(/[/?#]/)[1] ?? "";
  /* never home to the page being refused: a Financial Controller (home Reports) without the owner's Reports grant was sent
     from /reports to /reports?locked=reports for ever — the browser's "too many redirects" (2026-12-19, A-to-Z test F6).
     My day (/home) is open to every signed-in person. */
  const home = g.home === seg ? "home" : g.home;
  const key = moduleOf(path);
  if (key && !g.mods.includes(key)) return key === "dashboard" ? `/${home}` : `/${home}?locked=${key}`;
  if ((seg === "connections" && !g.connections) || (seg === "reports" && !g.reports)) return `/${home}?locked=${seg}`;
  const needs = featureForPath(path.split(/[?#]/)[0]);
  if (needs && !hasFeature(g.features, needs)) return needs === "cleaning" || needs === "work-records" ? "/work" : `/${home}?locked=${needs}`;
  return null;
}
