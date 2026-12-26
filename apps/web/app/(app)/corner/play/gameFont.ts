import localFont from "next/font/local";

/**
 * Baloo 2, the games' display face (look, T2): numbers, titles, big words. One variable file (Latin plus ₹ × · – — ' ' … −, weights
 * 400–800, about 23 KB), cut from Google's file — how, in docs/sections/corner.md → Look. Body text in a game stays Manrope.
 *
 * Declared here and not in the root layout on purpose: Next preloads a font on every route under the file that declares it, and only
 * the games need this one. So `preload: false`, and only a game or the lobby that imports this pays for it; the lobby also calls
 * `document.fonts.load()` once, online, so the service worker keeps the file before anyone goes offline.
 *
 * `weight: "400 800"` makes Next write a font-weight range into the @font-face — without it a browser may treat the face as weight 400
 * and fake the bold. `baloo.variable` goes on the two scope roots (the lobby panel and the game frame), not on <html>; the games'
 * `--g-font` stack starts with `var(--font-baloo)`.
 */
export const baloo = localFont({
  src: "../../../../public/fonts/Baloo2.woff2",
  variable: "--font-baloo",
  display: "swap",
  weight: "400 800",
  preload: false,
});
