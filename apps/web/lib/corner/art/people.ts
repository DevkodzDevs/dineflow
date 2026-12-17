/**
 * The characters (look, T2): Ravi the waiter, Selvi the chef, the batter, the bowler and the fielder — ported from the approved
 * mock (`GamesMock/mock.html`, symbols #ravi #selvi #batter #bowler #fielder) with only the changes the plan allows:
 *  - each piece is a self-contained SVG document with its own gradient ids (`ravi-silver`, `selvi-check`, …);
 *  - the batter's two `<text>` are gone (the jersey "7" is a path, "RAVI" is dropped) and the bat is its own piece (below);
 *  - Ravi and Selvi have three moods — `idle` (the mock's drawing, unchanged), `cheer`, `oops` — that swap only brows and mouth;
 *  - a bust is the same drawing under a tighter viewBox (head and shoulders), not a second drawing.
 * Never imported by the page chunk (guard rail in look.test.ts); games and the lobby load it lazily.
 *
 * THE BAT. The swing is a rotation of `bat` about the grip. In the mock the bat was a group `rotate(-28 196 100)` inside the batter's
 * 260×440 box, so:
 *  - `BATTER_BAT_PIVOT` = (196, 100) in the batter piece's own units — where the bat's pivot goes, as a fraction of the batter's box:
 *    x 196/260, y 100/440;
 *  - in the `bat` piece the same point is (24, 244) of its 48×250 box (fraction 0.5, 0.976): the middle of the grip's lower end;
 *  - `BAT_REST_DEG` = -28 is the pose in the mock (leaning back over the shoulder); positive degrees swing it clockwise
 *    (towards the ball side on screen). CSS: `transform-origin: 50% 97.6%; rotate: <deg>deg`, or on a canvas
 *    `translate(pivot) rotate(rad) translate(-24, -244)`.
 * Draw order: batter body, then the bat, so the glove (part of the body) sits under the bat as in the mock.
 */
import { linear, piece, type Piece } from "./svg";

export type Mood = "idle" | "cheer" | "oops";
export const MOODS: readonly Mood[] = ["idle", "cheer", "oops"];

/* ───────── shared bits ───────── */

const silver = (p: string) => linear(`${p}-silver`, [[0, "#f4f7fa"], [1, "#a9b4bf"]]);
const skin = (p: string) => linear(`${p}-skin`, [[0, "#000", 0], [1, "#000", 0.12]], 1, 0);

/* ───────── RAVI the waiter (front, tray up): 220 × 430 ───────── */

const RAVI_BROWS: Record<Mood, string> = {
  idle: `<path d="M84 84 q8 -5 16 0 M110 84 q8 -5 16 0" stroke="#1d1411" stroke-width="4.5" stroke-linecap="round" fill="none"/>`,
  cheer: `<path d="M84 80 q8 -8 16 0 M110 80 q8 -8 16 0" stroke="#1d1411" stroke-width="4.5" stroke-linecap="round" fill="none"/>`,
  oops: `<path d="M84 88 q10 -2 16 -9 M110 79 q6 7 16 9" stroke="#1d1411" stroke-width="4.5" stroke-linecap="round" fill="none"/>`,
};
const RAVI_MOUTH: Record<Mood, string> = {
  idle: `<path d="M94 124 Q105 134 116 124" stroke="#5a2414" stroke-width="3.5" fill="#fff" stroke-linecap="round"/>`,
  cheer: `<path d="M91 122 Q105 146 119 122 Z" stroke="#5a2414" stroke-width="3.5" fill="#7a1f2b" stroke-linejoin="round"/><path d="M98 134 Q105 141 112 134 Q105 129 98 134 Z" fill="#e8667a"/>`,
  oops: `<path d="M95 131 Q105 121 115 131" stroke="#5a2414" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
};

function raviBody(mood: Mood): string {
  return `<defs>${silver("ravi")}${skin("ravi")}</defs>
<ellipse cx="105" cy="418" rx="66" ry="11" fill="#000" opacity=".2"/>
<path d="M72 268 L136 268 L140 402 L112 402 L104 310 L96 402 L68 402 Z" fill="#26232e"/>
<ellipse cx="80" cy="406" rx="24" ry="10" fill="#141218"/><ellipse cx="128" cy="406" rx="24" ry="10" fill="#141218"/>
<path d="M62 160 Q44 200 46 252" stroke="#fbfbfb" stroke-width="26" stroke-linecap="round" fill="none"/>
<path d="M62 160 Q44 200 46 252" stroke="#d9dde3" stroke-width="26" stroke-linecap="round" fill="none" opacity=".35" stroke-dasharray="1 200"/>
<circle cx="47" cy="262" r="12" fill="#b07148"/>
<path d="M30 222 h30 v52 h-30 z" fill="#fff" stroke="#e6e6e6"/><path d="M30 262 h30 v6 h-30z" fill="#e23b4a"/>
<path d="M58 152 Q105 132 150 152 L154 276 Q105 288 54 276 Z" fill="#fdfdfd"/>
<path d="M66 160 L94 160 L105 236 L116 160 L144 160 L148 274 Q105 286 62 274 Z" fill="#8c1d40"/>
<path d="M66 160 L94 160 L105 236 L80 250 Z" fill="#a52650" opacity=".6"/>
<circle cx="105" cy="248" r="4" fill="#f5c542"/><circle cx="105" cy="263" r="4" fill="#f5c542"/>
<path d="M88 150 L105 160 L122 150 L118 166 L105 160 L92 166 Z" fill="#141218"/>
<path d="M148 160 Q176 140 178 104" stroke="#fdfdfd" stroke-width="26" stroke-linecap="round" fill="none"/>
<circle cx="178" cy="92" r="12" fill="#b07148"/>
<ellipse cx="176" cy="80" rx="56" ry="10" fill="url(#ravi-silver)" stroke="#8d99a6" stroke-width="2"/>
<path d="M140 78 Q176 22 212 78 Z" fill="url(#ravi-silver)" stroke="#8d99a6" stroke-width="2"/>
<circle cx="176" cy="36" r="6" fill="#c8d0d8" stroke="#8d99a6" stroke-width="2"/>
<path d="M156 64 Q166 44 186 40" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>
<rect x="96" y="124" width="18" height="24" rx="6" fill="#9c6040"/>
<circle cx="70" cy="100" r="9" fill="#a8693f"/><circle cx="140" cy="100" r="9" fill="#a8693f"/>
<ellipse cx="105" cy="96" rx="36" ry="40" fill="#b97a50"/>
<ellipse cx="105" cy="96" rx="36" ry="40" fill="url(#ravi-skin)"/>
<path d="M68 92 Q64 50 106 50 Q146 50 142 94 Q138 70 118 66 Q98 76 80 70 Q70 78 68 92 Z" fill="#1d1411"/>
<path d="M98 54 Q86 60 82 72" stroke="#3a2a24" stroke-width="3" fill="none"/>
${RAVI_BROWS[mood]}
<ellipse cx="92" cy="98" rx="7.5" ry="9" fill="#fff"/><ellipse cx="118" cy="98" rx="7.5" ry="9" fill="#fff"/>
<circle cx="93" cy="100" r="4.6" fill="#1d1411"/><circle cx="119" cy="100" r="4.6" fill="#1d1411"/>
<circle cx="94.5" cy="98" r="1.6" fill="#fff"/><circle cx="120.5" cy="98" r="1.6" fill="#fff"/>
<path d="M90 116 Q105 108 120 116 Q112 120 105 117 Q98 120 90 116 Z" fill="#1d1411"/>
${RAVI_MOUTH[mood]}
<circle cx="80" cy="112" r="7" fill="#ff7a6b" opacity=".28"/><circle cx="130" cy="112" r="7" fill="#ff7a6b" opacity=".28"/>`;
}

/** Ravi at full length. Natural size 220 × 430. */
export const ravi = (mood: Mood = "idle"): Piece => piece("ravi", [0, 0, 220, 430], raviBody(mood));
/** Ravi, head and shoulders (the tray stays in): the same drawing under a tighter viewBox. Natural size 200 × 210. */
export const raviBust = (mood: Mood = "idle"): Piece => piece("ravi", [26, 16, 200, 210], raviBody(mood));

/* ───────── SELVI the chef (front, ladle up): 220 × 440 ───────── */

const SELVI_BROWS: Record<Mood, string> = {
  idle: `<path d="M90 100 q8 -5 15 0 M115 100 q8 -5 15 0" stroke="#1d1411" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  cheer: `<path d="M90 96 q8 -8 15 0 M115 96 q8 -8 15 0" stroke="#1d1411" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  oops: `<path d="M90 104 q9 -1 15 -8 M115 96 q6 7 15 8" stroke="#1d1411" stroke-width="4" stroke-linecap="round" fill="none"/>`,
};
const SELVI_MOUTH: Record<Mood, string> = {
  idle: `<path d="M96 130 Q110 142 124 130 Q110 136 96 130 Z" fill="#7a1f2b" stroke="#7a1f2b" stroke-width="3" stroke-linejoin="round"/>`,
  cheer: `<path d="M94 128 Q110 152 126 128 Z" fill="#7a1f2b" stroke="#7a1f2b" stroke-width="3" stroke-linejoin="round"/><path d="M102 140 Q110 147 118 140 Q110 135 102 140 Z" fill="#ff7a8a"/>`,
  oops: `<path d="M98 138 Q110 127 122 138" stroke="#7a1f2b" stroke-width="4" fill="none" stroke-linecap="round"/>`,
};

function selviBody(mood: Mood): string {
  return `<defs>${silver("selvi")}${skin("selvi")}<pattern id="selvi-check" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#fff" opacity=".35"/><rect x="5" y="5" width="5" height="5" fill="#fff" opacity=".35"/></pattern></defs>
<ellipse cx="110" cy="428" rx="66" ry="11" fill="#000" opacity=".2"/>
<path d="M76 280 L144 280 L146 412 L118 412 L110 322 L102 412 L74 412 Z" fill="#3b3f4a"/>
<path d="M76 280 L144 280 L146 412 L118 412 L110 322 L102 412 L74 412 Z" fill="url(#selvi-check)" opacity=".5"/>
<ellipse cx="86" cy="416" rx="22" ry="9" fill="#141218"/><ellipse cx="134" cy="416" rx="22" ry="9" fill="#141218"/>
<path d="M60 168 Q110 148 160 168 L166 290 Q110 302 54 290 Z" fill="#fdfdfd"/>
<path d="M110 170 L110 292" stroke="#e7e9ee" stroke-width="3"/>
<g fill="#c7cdd6"><circle cx="94" cy="196" r="4.5"/><circle cx="126" cy="196" r="4.5"/><circle cx="94" cy="222" r="4.5"/><circle cx="126" cy="222" r="4.5"/><circle cx="94" cy="248" r="4.5"/><circle cx="126" cy="248" r="4.5"/></g>
<path d="M86 160 Q110 182 134 160 L130 176 Q110 192 90 176 Z" fill="#ff7a1a"/>
<path d="M104 176 l6 22 l6 -22z" fill="#ff7a1a"/>
<path d="M64 176 Q40 212 66 246" stroke="#fdfdfd" stroke-width="26" stroke-linecap="round" fill="none"/>
<circle cx="70" cy="252" r="11" fill="#a1623e"/>
<path d="M156 176 Q186 160 190 120" stroke="#fdfdfd" stroke-width="26" stroke-linecap="round" fill="none"/>
<circle cx="190" cy="110" r="12" fill="#a1623e"/>
<path d="M192 108 L200 40" stroke="#8a95a1" stroke-width="7" stroke-linecap="round"/>
<path d="M186 44 a16 12 0 1 0 30 -4 z" fill="url(#selvi-silver)" stroke="#7f8b97" stroke-width="2"/>
<rect x="101" y="138" width="18" height="24" rx="6" fill="#965a38"/>
<circle cx="74" cy="114" r="8" fill="#9c5f3b"/><circle cx="146" cy="114" r="8" fill="#9c5f3b"/>
<circle cx="74" cy="126" r="3.5" fill="#f5c542"/><circle cx="146" cy="126" r="3.5" fill="#f5c542"/>
<ellipse cx="110" cy="110" rx="36" ry="39" fill="#a8693f"/>
<ellipse cx="110" cy="110" rx="36" ry="39" fill="url(#selvi-skin)"/>
<path d="M74 106 Q72 80 92 76 L128 76 Q148 80 146 106 Q140 88 110 90 Q80 88 74 106 Z" fill="#1d1411"/>
<path d="M78 82 h64 v-14 h-64z" fill="#f1f3f6" stroke="#dfe3e8"/>
<circle cx="84" cy="48" r="20" fill="#fff"/><circle cx="110" cy="38" r="24" fill="#fff"/><circle cx="136" cy="48" r="20" fill="#fff"/>
<path d="M70 52 Q110 30 150 52 L142 70 H78 Z" fill="#fff"/>
<path d="M96 30 q8 -6 16 -4" stroke="#e5e8ec" stroke-width="3" fill="none"/>
<circle cx="110" cy="96" r="3.4" fill="#e11d48"/>
${SELVI_BROWS[mood]}
<ellipse cx="97" cy="113" rx="7" ry="8.5" fill="#fff"/><ellipse cx="123" cy="113" rx="7" ry="8.5" fill="#fff"/>
<circle cx="98" cy="115" r="4.4" fill="#1d1411"/><circle cx="124" cy="115" r="4.4" fill="#1d1411"/>
<circle cx="99.5" cy="113" r="1.5" fill="#fff"/><circle cx="125.5" cy="113" r="1.5" fill="#fff"/>
<path d="M92 107 l-5 -3 M128 107 l5 -3" stroke="#1d1411" stroke-width="2.5" stroke-linecap="round"/>
${SELVI_MOUTH[mood]}
<circle cx="84" cy="128" r="7" fill="#ff7a6b" opacity=".3"/><circle cx="136" cy="128" r="7" fill="#ff7a6b" opacity=".3"/>`;
}

/** Selvi at full length. Natural size 220 × 440. */
export const selvi = (mood: Mood = "idle"): Piece => piece("selvi", [0, 0, 220, 440], selviBody(mood));
/** Selvi, head and shoulders (toque and ladle stay in). Natural size 190 × 214. */
export const selviBust = (mood: Mood = "idle"): Piece => piece("selvi", [36, 10, 190, 214], selviBody(mood));

/* ───────── the BATTER from behind: 260 × 440, no bat, no writing ───────── */

/** The batter's pivot for the bat, as units of the batter's own 260 × 440 box (see the header). */
export const BATTER_BAT_PIVOT = { x: 196, y: 100 } as const;
/** The bat's pose in the mock, degrees clockwise (negative = leaning back). */
export const BAT_REST_DEG = -28;
/** The same pivot inside the bat piece (48 × 250), in its own units. */
export const BAT_PIVOT = { x: 24, y: 244 } as const;

/** The jersey's "7" as a path (the mock had it as text): top bar, slanting stem, a navy outline. Spans about x 98–142, y 199–247. */
const SEVEN = `<path d="M98 200 H143 V212 L125 247 H110 L127 212 H98 Z" fill="#ffd23f" stroke="#1e3a8a" stroke-width="3" stroke-linejoin="round"/>`;

export const batter = (): Piece => piece("batter", [0, 0, 260, 440], `<ellipse cx="120" cy="428" rx="76" ry="13" fill="#000" opacity=".28"/>
<g>
<rect x="76" y="292" width="40" height="124" rx="14" fill="#fbfbfb"/><rect x="124" y="292" width="40" height="124" rx="14" fill="#fbfbfb"/>
<path d="M86 300 v108 M96 300 v108 M106 300 v108 M134 300 v108 M144 300 v108 M154 300 v108" stroke="#e1e5ea" stroke-width="3"/>
<rect x="70" y="410" width="50" height="16" rx="7" fill="#fff" stroke="#d6dbe1"/><rect x="122" y="410" width="50" height="16" rx="7" fill="#fff" stroke="#d6dbe1"/>
</g>
<path d="M74 262 h92 l-4 40 h-84z" fill="#1e3a8a"/>
<path d="M62 156 Q120 136 178 156 L182 270 Q120 282 58 270 Z" fill="#2563eb"/>
<path d="M62 156 Q120 136 178 156 L180 176 Q120 158 60 176 Z" fill="#f97316"/>
${SEVEN}
<path d="M170 170 Q200 150 198 112" stroke="#2563eb" stroke-width="28" stroke-linecap="round" fill="none"/>
<path d="M70 170 Q96 128 178 112" stroke="#2563eb" stroke-width="26" stroke-linecap="round" fill="none"/>
<rect x="176" y="92" width="34" height="30" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
<rect x="104" y="126" width="32" height="26" rx="8" fill="#8f5636"/>
<path d="M78 110 Q76 58 120 56 Q164 58 162 110 Q162 128 150 134 H90 Q78 128 78 110 Z" fill="#1e293b"/>
<path d="M84 70 Q120 48 156 70" stroke="#334155" stroke-width="6" fill="none"/>
<path d="M90 134 h60 v10 q-30 10 -60 0z" fill="#0f172a"/>
<path d="M162 100 q10 4 10 18 M78 100 q-10 4 -10 18" stroke="#94a3b8" stroke-width="4" fill="none"/>
<circle cx="120" cy="70" r="5" fill="#f97316"/>`);

/**
 * The bat, upright, its grip's lower end at the bottom: the mock's group (grip rect, four tape lines, blade, spine) with the
 * `rotate(-28 196 100)` taken off. The viewBox 172 -144 48 250 is the group's own coordinates, so the numbers are the mock's.
 */
export const bat = (): Piece => piece("bat", [172, -144, 48, 250], `<rect x="188" y="20" width="16" height="74" rx="7" fill="#1f2937"/>
<path d="M188 34 h16 M188 46 h16 M188 58 h16 M188 70 h16" stroke="#374151" stroke-width="3"/>
<rect x="178" y="-140" width="36" height="164" rx="12" fill="#f3dcae" stroke="#c79c5e" stroke-width="3"/>
<path d="M196 -132 v148" stroke="#e2c38a" stroke-width="4"/>`);

/* ───────── the BOWLER (front, running in): 120 × 220 ───────── */

export const bowler = (): Piece => piece("bowler", [0, 0, 120, 220], `<ellipse cx="60" cy="212" rx="34" ry="6" fill="#000" opacity=".25"/>
<path d="M48 130 L40 200 M72 130 L86 196" stroke="#f1f5f9" stroke-width="16" stroke-linecap="round"/>
<path d="M36 70 Q60 60 84 70 L86 136 Q60 144 34 136 Z" fill="#f8fafc"/>
<path d="M36 70 Q60 60 84 70 L85 86 Q60 76 35 86 Z" fill="#16a34a"/>
<path d="M82 76 Q100 50 98 18" stroke="#f8fafc" stroke-width="13" stroke-linecap="round" fill="none"/>
<circle cx="98" cy="14" r="7" fill="#dc2626"/>
<path d="M38 80 Q22 100 24 120" stroke="#f8fafc" stroke-width="12" stroke-linecap="round" fill="none"/>
<circle cx="60" cy="44" r="18" fill="#c08457"/>
<path d="M42 40 Q44 22 60 22 Q78 22 78 40 Z" fill="#16a34a"/><path d="M76 38 h16 v5 h-16z" fill="#15803d"/>`);

/* ───────── the FIELDER: 100 × 180 ───────── */

export const fielder = (): Piece => piece("fielder", [0, 0, 100, 180], `<ellipse cx="50" cy="172" rx="30" ry="6" fill="#000" opacity=".22"/>
<path d="M40 110 L34 166 M60 110 L66 166" stroke="#f1f5f9" stroke-width="14" stroke-linecap="round"/>
<path d="M28 60 Q50 52 72 60 L74 116 Q50 124 26 116 Z" fill="#f8fafc"/>
<path d="M28 60 Q50 52 72 60 L73 74 Q50 66 27 74 Z" fill="#16a34a"/>
<path d="M30 70 Q14 92 22 108 M70 70 Q86 92 78 108" stroke="#f8fafc" stroke-width="11" stroke-linecap="round" fill="none"/>
<circle cx="50" cy="38" r="16" fill="#9c6040"/>
<path d="M34 34 Q36 18 50 18 Q66 18 66 34 Z" fill="#16a34a"/><path d="M34 32 h-12 v5 h12z" fill="#15803d"/>`);

/** Every finished people piece, so tests (and the harness) can walk them. */
export const ART = {
  ravi_idle: ravi("idle"), ravi_cheer: ravi("cheer"), ravi_oops: ravi("oops"),
  ravi_bust_idle: raviBust("idle"), ravi_bust_cheer: raviBust("cheer"), ravi_bust_oops: raviBust("oops"),
  selvi_idle: selvi("idle"), selvi_cheer: selvi("cheer"), selvi_oops: selvi("oops"),
  selvi_bust_idle: selviBust("idle"), selvi_bust_cheer: selviBust("cheer"), selvi_bust_oops: selviBust("oops"),
  batter: batter(), bat: bat(), bowler: bowler(), fielder: fielder(),
} satisfies Record<string, Piece>;
