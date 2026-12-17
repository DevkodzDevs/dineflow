/**
 * The characters (look, T2): Ravi the waiter and Selvi the chef — ported from the approved
 * mock (`GamesMock/mock.html`, symbols #ravi #selvi) with only the changes the plan allows:
 *  - each piece is a self-contained SVG document with its own gradient ids (`ravi-silver`, `selvi-check`, …);
 *  - Ravi and Selvi have three moods — `idle` (the mock's drawing, unchanged), `cheer`, `oops` — that swap only brows and mouth;
 *  - a bust is the same drawing under a tighter viewBox (head and shoulders), not a second drawing.
 * Never imported by the page chunk (guard rail in look.test.ts); games and the lobby load it lazily.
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

/** Every finished people piece, so tests (and the harness) can walk them. */
export const ART = {
  ravi_idle: ravi("idle"), ravi_cheer: ravi("cheer"), ravi_oops: ravi("oops"),
  ravi_bust_idle: raviBust("idle"), ravi_bust_cheer: raviBust("cheer"), ravi_bust_oops: raviBust("oops"),
  selvi_idle: selvi("idle"), selvi_cheer: selvi("cheer"), selvi_oops: selvi("oops"),
  selvi_bust_idle: selviBust("idle"), selvi_bust_cheer: selviBust("cheer"), selvi_bust_oops: selviBust("oops"),
} satisfies Record<string, Piece>;
