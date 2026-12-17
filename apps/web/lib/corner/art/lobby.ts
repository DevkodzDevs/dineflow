/**
 * The lobby's art (look, T4): the party popper beside the title and the three cards' scenery — ported from the approved mock's lobby
 * (`GamesMock/mock.html` lines 382–471) with only the changes the plan allows: no `<text>` (the mock's "₹?" is DOM text now), ids
 * prefixed per piece, and the scenes drawn on a transparent square so the card's own CSS gradient shows first and through them (the card
 * is a different shape at every width, so a scene is cover-fitted, bottom-anchored, and the characters stand on top as separate pieces).
 *
 * Characters and dishes are not redrawn here: the lobby takes `people.ts` and `food.ts` as they are. This file holds only what is the
 * lobby's own: `popper` and one scene per card (Double Up's is drawn here, new in 2026-12). Never imported by the page chunk (guard rail in look.test.ts) — `LobbyArt.tsx`
 * is a `next/dynamic` chunk.
 */
import { piece, type Piece } from "./svg";

/** The party popper: a striped cone, a mouth, three streamers and some confetti. Natural size 120 × 120. */
export const popper = (): Piece => piece("lpop", [0, 0, 120, 120], `<defs><linearGradient id="lpop-cone" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ffb627"/><stop offset="1" stop-color="#ff7a59"/></linearGradient></defs>
<path d="M51 69 C58 42 82 48 79 20" stroke="#ff4f8b" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M54 66 C80 58 97 72 109 50" stroke="#4cc9ff" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M48 64 C45 42 60 30 53 8" stroke="#ffd23f" stroke-width="5" stroke-linecap="round" fill="none"/>
<path d="M14 108 L34 52 L68 86 Z" fill="url(#lpop-cone)"/>
<path d="M22 86 L38 98 M27 71 L46 87 M32 58 L54 78" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>
<path d="M14 108 L34 52 L40 58 Z" fill="#000" opacity=".1"/>
<ellipse cx="51" cy="69" rx="24" ry="7" transform="rotate(45 51 69)" fill="#a8361e"/>
<ellipse cx="51" cy="69" rx="20" ry="4.5" transform="rotate(45 51 69)" fill="#5a1d10"/>
<circle cx="89" cy="30" r="4.5" fill="#ffd23f"/><circle cx="101" cy="62" r="3.5" fill="#ff4f8b"/><circle cx="68" cy="14" r="3.5" fill="#4cc9ff"/>
<circle cx="30" cy="30" r="3" fill="#a855f7"/><circle cx="112" cy="30" r="3" fill="#fff"/>
<rect x="94" y="44" width="9" height="5" rx="1.5" transform="rotate(-30 98 46)" fill="#fff"/>
<rect x="72" y="36" width="9" height="5" rx="1.5" transform="rotate(35 76 38)" fill="#4cc9ff"/>
<rect x="40" y="18" width="9" height="5" rx="1.5" transform="rotate(-20 44 20)" fill="#ff4f8b"/>`);

/* ───────── the three cards' scenery: 400 × 400, transparent, the lower part drawn ───────── */

/** The mock's faint tile wall, in rows. */
const tiles = (() => {
  let s = "";
  for (let r = 0; r < 6; r++) for (let c = -1; c < 7; c++) s += `<rect x="${c * 62 + (r % 2 ? 31 : 0)}" y="${r * 42}" width="58" height="38"/>`;
  return s;
})();

/** Kitchen Rush: the tiled wall and the steel pass along the bottom. */
export const kitchenScene = (): Piece => piece("lkr", [0, 0, 400, 400], `<g opacity=".14" fill="#fff">${tiles}</g>
<rect x="0" y="300" width="400" height="100" fill="#cfd6dd"/>
<rect x="0" y="300" width="400" height="10" fill="#eef2f6"/>
<rect x="0" y="310" width="400" height="6" fill="#000" opacity=".07"/>`);

/** Menu Master: two spotlight beams and a few specks of confetti. */
export const quizScene = (): Piece => piece("lmm", [0, 0, 400, 400], `<path d="M150 -10 L212 -10 L340 400 L40 400 Z" fill="#fff" opacity=".07"/>
<path d="M250 -10 L290 -10 L400 400 L230 400 Z" fill="#fff" opacity=".05"/>
<g opacity=".6"><circle cx="330" cy="70" r="6" fill="#ffd23f"/><circle cx="296" cy="38" r="4" fill="#4cc9ff"/><circle cx="76" cy="160" r="5" fill="#ff5f8f"/><circle cx="46" cy="64" r="4" fill="#ffd23f"/><circle cx="364" cy="170" r="4" fill="#ff5f8f"/><circle cx="150" cy="30" r="3.5" fill="#4cc9ff"/></g>`);

/**
 * Double Up: the faint grid of the 4 × 4 board behind, and three plates climbing from the lower left to the upper right, each one
 * twice the last — 2, 4, 8. The numbers are strokes (a path), never text. Plates are seen from above: shadow, rim, well.
 */
const plateAt = (cx: number, cy: number, r: number, tint: string, glyph: string): string => `<ellipse cx="${cx + 3}" cy="${cy + r * 0.2 + 5}" rx="${r}" ry="${r * 0.94}" fill="#000" opacity=".22"/>
<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fffdf4" stroke="#e6dac0" stroke-width="3"/>
<circle cx="${cx}" cy="${cy}" r="${r * 0.8}" fill="${tint}" stroke="#d9c9a3" stroke-width="2"/>
<g transform="translate(${cx} ${cy}) scale(${r / 52})" fill="none" stroke="#3a2a1a" stroke-width="9" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>`;
const GLYPH_2 = `<path d="M-15 -12 Q-15 -26 0 -26 Q15 -26 15 -11 Q15 -2 -15 24 H16"/>`;
const GLYPH_4 = `<path d="M7 24 V-25 L-17 9 H19"/>`;
const GLYPH_8 = `<circle cx="0" cy="-12" r="11.5"/><circle cx="0" cy="12" r="13.5"/>`;
const gridTiles = (() => {
  let s = "";
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) s += `<rect x="${110 + c * 58}" y="${14 + r * 58}" width="52" height="52" rx="10"/>`;
  return s;
})();
export const doubleUpScene = (): Piece => piece("ldu", [0, 0, 400, 400], `<g opacity=".13" fill="#fff">${gridTiles}</g>
${plateAt(122, 216, 34, "#fff3cf", GLYPH_2)}
${plateAt(192, 168, 40, "#ffdc9a", GLYPH_4)}
${plateAt(260, 114, 46, "#ffb36b", GLYPH_8)}`);

/** Every finished lobby piece, so tests (and the harness) can walk them. */
export const ART = {
  popper: popper(),
  kitchen_scene: kitchenScene(), quiz_scene: quizScene(), double_up_scene: doubleUpScene(),
} satisfies Record<string, Piece>;
