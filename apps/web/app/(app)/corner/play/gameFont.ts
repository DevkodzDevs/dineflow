import localFont from "next/font/local";

/**
 * Red Hat Display, the games' display face: numbers, titles, buttons. One variable file (Latin plus ₹ × · – — ' ' … −, weights
 * 300–900, about 21 KB), cut from Google's file — how, in docs/sections/corner.md → Look. Body text in a game stays Manrope.
 *
 * Declared here and not in the root layout on purpose: Next preloads a font on every route under the file that declares it, and only
 * the games need this one. So `preload: false`, and only a game or the lobby that imports this pays for it; the lobby also calls
 * `document.fonts.load()` once, online, so the service worker keeps the file before anyone goes offline.
 *
 * `weight` as a range makes Next write a font-weight range into the @font-face — without it a browser may treat the face as weight 400
 * and fake the bold. `gameFont.variable` goes on the two scope roots (the lobby panel and the game frame), not on <html>; the games'
 * `--g-font` stack starts with `var(--font-game)`.
 */
export const gameFont = localFont({
  src: "../../../../public/fonts/RedHatDisplay.woff2",
  variable: "--font-game",
  display: "swap",
  weight: "300 900",
  preload: false,
});
