/**
 * The lobby's art (look, T4): the party popper beside the title and the four cards' scenery — ported from the approved mock's lobby
 * (`GamesMock/mock.html` lines 382–471) with only the changes the plan allows: no `<text>` (the mock's "₹?" is DOM text now), ids
 * prefixed per piece, and the scenes drawn on a transparent square so the card's own CSS gradient shows first and through them (the card
 * is a different shape at every width, so a scene is cover-fitted, bottom-anchored, and the characters stand on top as separate pieces).
 *
 * Characters and dishes are not redrawn here: the lobby takes `people.ts` and `food.ts` as they are. This file holds only what is the
 * lobby's own: `popper`, `glow`, `ball`, one scene per card. Never imported by the page chunk (guard rail in look.test.ts) — `LobbyArt.tsx`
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

/** A soft round light for behind the ball. Natural size 140 × 140. */
export const glow = (): Piece => piece("lglow", [0, 0, 140, 140], `<defs><radialGradient id="lglow-g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6c8" stop-opacity=".9"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient></defs>
<circle cx="70" cy="70" r="70" fill="url(#lglow-g)"/>`);

/** The cricket ball, seam and shine. Natural size 40 × 40. */
export const ball = (): Piece => piece("lball", [0, 0, 40, 40], `<circle cx="20" cy="22" r="18" fill="#000" opacity=".18"/>
<circle cx="20" cy="20" r="18" fill="#dc2626"/>
<path d="M7 13 Q20 24 33 13 M7 27 Q20 16 33 27" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/>
<path d="M9 10 Q15 4 22 4" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".45"/>`);

/* ───────── the four cards' scenery: 400 × 400, transparent, the lower part drawn ───────── */

/** Super Over: stars, two rolling hills of outfield and the pitch. */
export const superOverScene = (): Piece => piece("lso", [0, 0, 400, 400], `<g opacity=".25" fill="#fff"><circle cx="60" cy="50" r="3"/><circle cx="130" cy="28" r="2"/><circle cx="300" cy="60" r="3"/><circle cx="360" cy="30" r="2"/><circle cx="220" cy="92" r="2"/><circle cx="24" cy="120" r="2"/></g>
<path d="M0 290 Q200 232 400 290 V400 H0Z" fill="#22a447"/>
<path d="M0 316 Q200 262 400 316 V400 H0Z" fill="#1d9440"/>
<path d="M112 400 L158 272 L186 272 L240 400Z" fill="#e2c48b"/>
<path d="M140 400 L166 272 M212 400 L178 272" stroke="#c9a96b" stroke-width="2" opacity=".7"/>`);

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

/** Carrom: the board on its side at a jaunty angle (the mock's 12°), with the queen, a few coins and the striker. */
export const carromScene = (): Piece => piece("lcb", [-210, -210, 420, 420], `<g transform="translate(0 -52) rotate(12) scale(.84)">
<rect x="-150" y="-142" width="300" height="300" rx="16" fill="#000" opacity=".25"/>
<rect x="-150" y="-150" width="300" height="300" rx="16" fill="#3d1f0e"/>
<rect x="-128" y="-128" width="256" height="256" rx="6" fill="#f3d8a6"/>
<g fill="#1a0f08"><circle cx="-112" cy="-112" r="15"/><circle cx="112" cy="-112" r="15"/><circle cx="-112" cy="112" r="15"/><circle cx="112" cy="112" r="15"/></g>
<circle r="34" fill="none" stroke="#b03a2e" stroke-width="3"/>
<circle r="11" fill="#d62839" stroke="#8d1520" stroke-width="2"/>
<g stroke-width="2"><circle cx="-24" cy="-8" r="11" fill="#fff6e0" stroke="#cdb88f"/><circle cx="20" cy="-14" r="11" fill="#2b2118" stroke="#000"/><circle cx="2" cy="24" r="11" fill="#fff6e0" stroke="#cdb88f"/><circle cx="-10" cy="-30" r="11" fill="#2b2118" stroke="#000"/><circle cx="28" cy="14" r="11" fill="#fff6e0" stroke="#cdb88f"/></g>
<circle cx="0" cy="84" r="16" fill="#fff" stroke="#3b82f6" stroke-width="4"/>
</g>`);

/** Every finished lobby piece, so tests (and the harness) can walk them. */
export const ART = {
  popper: popper(), glow: glow(), ball: ball(),
  super_over_scene: superOverScene(), kitchen_scene: kitchenScene(), quiz_scene: quizScene(), carrom_scene: carromScene(),
} satisfies Record<string, Piece>;
