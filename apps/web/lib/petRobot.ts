/**
 * The pet robot (2026-12-23 — the `pet-robot` add-on, packages/shared/src/features.ts). The property's add-on says whether
 * the robot may appear at all; this file holds what each device chose for itself — on or off (off until switched on), its
 * dress, its size on work screens, how lively it is and whether it feels the weather — in localStorage `df-pet`, announced by the `df-pet` window event.
 * Nothing of the robot loads while it is off. The robot itself is components/shell/PetRobot.tsx and lib/pet-robot/.
 */

export type WorkOutfit = "chef" | "waiter" | "manager" | "formal" | "staff";
export type Outfit = WorkOutfit | "kavasam" | "puyal" | "vaanam" | "velli";
export type Dress = "auto" | Outfit;
export type PetSize = "small" | "medium";
export type PetPace = "calm" | "normal" | "lively";
/** whose weather it feels: the real forecast over the property, or one that suits the season (lib/weather/season.ts) */
export type PetSkyFrom = "real" | "season";
export type PetPrefs = { on: boolean; dress: Dress; size: PetSize; pace: PetPace; weather: boolean; sky: PetSkyFrom };

/** Five work dresses, each for its screens, and four hero suits for the idle screen. `name` is used in its sentences. */
export const OUTFITS: { key: Outfit; label: string; name: string; where: string; hero?: boolean }[] = [
  { key: "chef", label: "Chef", name: "chef", where: "Kitchen" },
  { key: "waiter", label: "Waiter", name: "waiter", where: "Orders and billing" },
  { key: "manager", label: "Manager", name: "manager", where: "Dashboard and reports" },
  { key: "formal", label: "Front desk", name: "front desk", where: "Rooms and sign-in" },
  { key: "staff", label: "Staff", name: "staff", where: "Staff and stock" },
  { key: "kavasam", label: "Kavasam", name: "Kavasam armour", where: "Armour", hero: true },
  { key: "puyal", label: "Puyal", name: "Puyal storm", where: "Storm", hero: true },
  { key: "vaanam", label: "Vaanam", name: "Vaanam sky", where: "Sky", hero: true },
  { key: "velli", label: "Velli", name: "Velli star", where: "Night star", hero: true },
];
export const HEROES: Outfit[] = OUTFITS.filter((o) => o.hero).map((o) => o.key);
const isOutfit = (v: unknown): v is Outfit => OUTFITS.some((o) => o.key === v);

export const PET_DEFAULT: PetPrefs = { on: false, dress: "auto", size: "small", pace: "normal", weather: true, sky: "real" };
export const PET_EVENT = "df-pet";
/** "See it now" in the robot's settings: a window event with the sky to show (lib/weather/sky.ts) */
export const PET_SKY = "df-pet-sky";
const KEY = "df-pet";

/** What was stored, checked field by field: anything broken or unknown falls back to the default (off). */
export function parsePet(raw: string | null): PetPrefs {
  try {
    const v = JSON.parse(raw || "null") as Partial<PetPrefs> | null;
    if (!v || typeof v !== "object") return PET_DEFAULT;
    return {
      on: v.on === true,
      dress: v.dress === "auto" || isOutfit(v.dress) ? v.dress : "auto",
      size: v.size === "medium" ? "medium" : "small",
      pace: v.pace === "calm" || v.pace === "lively" ? v.pace : "normal",
      weather: v.weather !== false,   // only means something with the pet-weather add-on
      sky: v.sky === "season" ? "season" : "real",
    };
  } catch { return PET_DEFAULT; }
}
/** A choice the browser would not store (private mode): it lasts this visit. */
let kept: PetPrefs | null = null;
export function readPet(): PetPrefs {
  if (kept) return kept;
  try { return parsePet(localStorage.getItem(KEY)); } catch { return PET_DEFAULT; }
}
export function setPet(p: PetPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); kept = null; } catch { kept = p; }
  window.dispatchEvent(new Event(PET_EVENT));
}

/** The work dress that suits a screen (Auto). null: a screen with no job of its own keeps whoever was on duty last. */
const BY_ROUTE: [RegExp, WorkOutfit][] = [
  [/^\/kitchen(\/|$)/, "chef"],
  [/^\/(orders|tables|billing|invoices|online-orders|bar|kiosk|customers|menu)(\/|$)/, "waiter"],
  [/^\/(frontdesk|rooms|reservations|guests|facilities|channels)(\/|$)/, "formal"],
  [/^\/(staff|labour|attendance|corner|housekeeping|cleaning|work|work-records|inventory|tasks|home|scan)(\/|$)/, "staff"],
  [/^\/(dashboard|reports|pulse|tomorrow|proof|settings|intelligence|controls|audit|tax|payroll|chain|expenses|connections|files|me)(\/|$)/, "manager"],
];
export function dressForPath(path: string): WorkOutfit | null {
  for (const [re, o] of BY_ROUTE) if (re.test(path)) return o;
  return null;
}

/**
 * The sign-in page has no property, so it cannot ask whether the add-on is on. The app's frame writes the answer down on the
 * device each time it draws (signed in to a property with the add-on → "1", without → removed); the sign-in page shows the
 * robot only when that note is there AND the device's own switch is on. Signing in to a property without the add-on takes it away.
 */
const SIGNIN_KEY = "df-pet-signin";
export function noteSignIn(allowed: boolean) {
  try { if (allowed) localStorage.setItem(SIGNIN_KEY, "1"); else localStorage.removeItem(SIGNIN_KEY); } catch { /* this visit only */ }
}
export function signInAllowed(): boolean {
  try { return localStorage.getItem(SIGNIN_KEY) === "1"; } catch { return false; }
}

/** The robot's answer to one of the app's toasts (null: none — an "info" toast is just news). */
export type ToastReaction = "saved" | "oops" | "send" | "paid";
export function reactionFor(text: string, tone: "ok" | "err" | "info" = "ok"): ToastReaction | null {
  if (tone === "err") return "oops";
  if (tone !== "ok") return null;
  const t = text.toLowerCase();
  if (/\b(paid|settled)\b/.test(t)) return "paid";
  if (/sent to (the )?kitchen|\bkot\b|\bfired\b/.test(t)) return "send";
  return "saved";
}
