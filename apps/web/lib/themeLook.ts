/** What <html> wears for a theme choice (components/ui/Theme.tsx): its data-theme and its data-palette, or none.
 *  Four themes since 2026-11-16 (0186): "dark", "paper", "royal" (0119 — the paper theme with a palette on top) and "ember"
 *  (the dark theme with a palette on top); "system" follows the device, dark or paper — only when someone picks it.
 *  **Dark is the default** (2026-11-29, the owner: "dark by default; what the client chooses stays until they change it"):
 *  a device that has never chosen opens dark, whatever the device's own light/dark setting. The two colourful themes of
 *  0117/0118 ("colour", "bright") were retired by 0186: a cookie or saved choice still carrying either reads as the default. */
export type ThemeChoice = "dark" | "paper" | "royal" | "ember" | "system";
export type Palette = "royal" | "ember";
export type Look = { theme: "dark" | "paper"; palette: Palette | null };
export const DEFAULT_THEME: ThemeChoice = "dark";
export function lookFor(mode: ThemeChoice, deviceIsLight: boolean): Look {
  if (mode === "system") return { theme: deviceIsLight ? "paper" : "dark", palette: null };
  if (mode === "royal") return { theme: "paper", palette: mode };
  if (mode === "ember") return { theme: "dark", palette: mode };
  return { theme: mode, palette: null };
}
export const THEME_CHOICES: ThemeChoice[] = ["dark", "paper", "royal", "ember", "system"];
export const isThemeChoice = (v: unknown): v is ThemeChoice => typeof v === "string" && (THEME_CHOICES as string[]).includes(v);
/** The cookie that carries this device's choice, and the one that remembers what this device last saved to the login. */
export const THEME_COOKIE = "df-theme";
export const THEME_MARK_COOKIE = "df-theme-saved";
const pick = (cookie: string, name: string): ThemeChoice | null => {
  const v = cookie.match(new RegExp(`(?:^|; )${name}=([a-z]+)(?:;|$)`))?.[1];
  return isThemeChoice(v) ? v : null;
};
/** The device's own choice, or null if it has never made one (or carries a retired name). */
export const readThemeChoice = (cookie: string): ThemeChoice | null => pick(cookie, THEME_COOKIE);
/** What the device wears: its choice, else the default (dark). */
export const readThemeCookie = (cookie: string): ThemeChoice => readThemeChoice(cookie) ?? DEFAULT_THEME;
/** The theme this device last saved to the person's login (cleared on sign-out), or null. */
export const readThemeMark = (cookie: string): ThemeChoice | null => pick(cookie, THEME_MARK_COOKIE);

/**
 * Which theme a signed-in device wears, given
 *   device — this device's own choice (its cookie), or null if it never chose;
 *   mark   — the theme this device last saved to the login, or null;
 *   login  — the theme saved on the person's login (session_bundle), or null.
 * and whether the device's choice still has to be saved to the login.
 *
 * The rule: **the newest choice wins and is never undone.** A device whose choice differs from what it last saved made
 * that choice since — the save failed (offline, the database slow) or has not landed yet — so it keeps it and saves it
 * again; before 2026-11-29 the login's older value was put back on the next page and the choice "did not stay". A device
 * still on what it last saved has not chosen since, so a newer choice made on another device (the login's) is taken.
 */
export function settleTheme(device: ThemeChoice | null, mark: ThemeChoice | null, login: ThemeChoice | null): { wear: ThemeChoice; save: boolean } {
  if (!device) return { wear: login ?? DEFAULT_THEME, save: false };   // a new device: the person's saved theme, else dark
  if (device === login) return { wear: device, save: false };          // in step
  if (!login) return { wear: device, save: true };                     // nothing saved yet: this device's choice becomes theirs
  if (mark !== null && mark !== device) return { wear: device, save: true };   // chosen here since the last save: keep it, save it
  return { wear: login, save: false };                                  // chosen on another device since: follow it
}
