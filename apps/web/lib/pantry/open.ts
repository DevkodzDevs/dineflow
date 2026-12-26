/** How the rest of the app asks the Pantry to open one of its sheets (2026-12-27): Madz says "opening the list", leaves what was
 *  heard here, and the Pantry takes it — when it is on the screen already, or as soon as it is. Nothing is saved by it. */
export type PantryAsk = { what: "add" | "came" | "order" | "arrived" | "check" | "notes"; text?: string };
let want: PantryAsk | null = null;
export const PANTRY_EVENT = "df-pantry";
export const askPantry = (a: PantryAsk) => { want = a; window.dispatchEvent(new Event(PANTRY_EVENT)); };
export const takePantry = () => { const w = want; want = null; return w; };
