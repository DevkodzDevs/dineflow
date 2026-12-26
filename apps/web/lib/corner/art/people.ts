/**
 * The characters (look, redrawn 2026-12-18): Selvi the chef and Ravi the waiter.
 *
 * One style for both, so they read as a pair:
 *  - big-head proportions (the head is about 45 % of the height), so a face still reads on a phone and on the 120 px Ready card;
 *  - one warm outline colour (`OL`) round every shape, flat colour with one shade tone per material, no blur (the kit has no filters);
 *  - eyes with a gradient iris, pupil and two highlights; hands are fists or an open palm, never a dot.
 * Each piece is a self-contained SVG document with its own ids (`selvi-iris`, `ravi-silver`, …).
 *
 * Three moods — `idle`, `cheer`, `oops` — change only the face: each mood-dependent part is one line starting `<g data-mood="…">`
 * (brows, eyes, mouth, extra: sparkles for cheer, a sweat drop for oops). `art.test.ts` holds every changed line to that.
 * A bust is the same drawing under a tighter viewBox (head and shoulders), not a second drawing.
 * Never imported by the page chunk (guard rail in look.test.ts); games and the lobby load it lazily.
 */
import { linear, piece, type Piece } from "./svg";

export type Mood = "idle" | "cheer" | "oops";
export const MOODS: readonly Mood[] = ["idle", "cheer", "oops"];

/* ───────── shared bits ───────── */

/** The one outline colour. */
const OL = "#2b1813";
const ol = (w = 3.5) => `stroke="${OL}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const line = (d: string, colour: string, w: number, extra = "") =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
/** A mood-dependent part: one line, so a mood swap is a one-line diff. */
const moodPart = (name: string, body: string) => `<g data-mood="${name}">${body}</g>`;

const COAT = "#fbfcfe", COAT_SH = "#dde4ee", MOUTH = "#6e1a26", TONGUE = "#ff7a8a", BLUSH = "#ff6b6b";
const GOLD = "#f4c24f", GOLD_SH = "#c98f1c";

const silver = (p: string) => linear(`${p}-silver`, [[0, "#ffffff"], [0.55, "#d3dae2"], [1, "#9aa6b3"]], 1, 1);
const iris = (p: string) => linear(`${p}-iris`, [[0, "#1e0d07"], [1, "#94562e"]]);

/** An open eye centred at x, y. `lash` = -1 or 1 puts a lash flick on that side (Selvi); 0 = none. */
function eyeOpen(p: string, x: number, y: number, lash: -1 | 0 | 1): string {
  const flick = lash === 0 ? "" : line(`M${x + lash * 12} ${y - 7} l${lash * 7} -5 M${x + lash * 13} ${y - 1} l${lash * 7} -2`, OL, 3);
  return `<ellipse cx="${x}" cy="${y}" rx="12.5" ry="14.5" fill="#fff" ${ol(2.5)}/>`
    + `<ellipse cx="${x + 1}" cy="${y + 2}" rx="8.6" ry="10.4" fill="url(#${p}-iris)"/>`
    + `<ellipse cx="${x + 1}" cy="${y + 3}" rx="4.6" ry="5.6" fill="#140805"/>`
    + `<circle cx="${x + 4.6}" cy="${y - 2.6}" r="3.5" fill="#fff"/><circle cx="${x - 2.4}" cy="${y + 7}" r="1.7" fill="#fff" opacity=".9"/>`
    + line(`M${x - 13.5} ${y + 1} Q${x - 13.5} ${y - 15.5} ${x} ${y - 15.5} Q${x + 13.5} ${y - 15.5} ${x + 13.5} ${y + 1}`, OL, 5)
    + flick;
}
/** A happy, closed eye (an upward arc) centred at x, y. */
function eyeClosed(x: number, y: number, lash: -1 | 0 | 1): string {
  const flick = lash === 0 ? "" : line(`M${x + lash * 11} ${y + 1} l${lash * 6} -4`, OL, 3);
  return line(`M${x - 12} ${y + 4} Q${x} ${y - 13} ${x + 12} ${y + 4}`, OL, 5) + flick;
}
/** A four-point sparkle. */
const sparkle = (x: number, y: number, r: number) =>
  `<path d="M${x} ${y - r} Q${x + r * 0.2} ${y - r * 0.2} ${x + r} ${y} Q${x + r * 0.2} ${y + r * 0.2} ${x} ${y + r} Q${x - r * 0.2} ${y + r * 0.2} ${x - r} ${y} Q${x - r * 0.2} ${y - r * 0.2} ${x} ${y - r} Z" fill="#ffd23f" ${ol(2)}/>`;
/** A sweat drop with its shine. */
const sweat = (x: number, y: number) =>
  `<path d="M${x} ${y} Q${x + 8} ${y + 13} ${x} ${y + 18} Q${x - 8} ${y + 13} ${x} ${y} Z" fill="#9ad8ff" stroke="#2f6f9c" stroke-width="2.2" stroke-linejoin="round"/><path d="M${x - 2} ${y + 10} q-1 4 1 6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>`;
/** A sleeve-coloured fist at x, y (r 12) with two finger creases; `thumbRight` puts the thumb on the right. */
function fist(x: number, y: number, skin: string, crease: string, thumbRight: boolean): string {
  const tx = thumbRight ? x + 8 : x - 8;
  return `<circle cx="${x}" cy="${y}" r="12" fill="${skin}" ${ol()}/>`
    + line(`M${x - 8} ${y - 3} Q${x - 2} ${y - 5} ${x + 4} ${y - 2} M${x - 8} ${y + 4} Q${x - 2} ${y + 2} ${x + 4} ${y + 5}`, crease, 2.2)
    + `<ellipse cx="${tx}" cy="${y - 5}" rx="5" ry="6" fill="${skin}" ${ol(2.5)}/>`;
}

/* ───────── SELVI the chef (front, ladle up, hand on hip): 220 × 440 ───────── */

const S_SKIN = "#c47f52", S_SKIN_SH = "#a2613a", S_CREASE = "#7d4528", S_HAIR = "#2a161b", S_HAIR_HI = "#6a4552";
const ORANGE = "#ff7a1a", ORANGE_SH = "#e2620a";

const SELVI_BROWS: Record<Mood, string> = {
  idle: line("M74 132 Q86 124 98 129 M122 129 Q134 124 146 132", S_HAIR, 4.8),
  cheer: line("M74 126 Q86 116 98 122 M122 122 Q134 116 146 126", S_HAIR, 4.8),
  oops: line("M74 134 Q87 132 98 123 M122 123 Q133 132 146 134", S_HAIR, 4.8),
};
const SELVI_EYES: Record<Mood, string> = {
  idle: eyeOpen("selvi", 86, 154, -1) + eyeOpen("selvi", 134, 154, 1),
  cheer: eyeClosed(86, 156, -1) + eyeClosed(134, 156, 1),
  oops: eyeOpen("selvi", 86, 154, -1) + eyeOpen("selvi", 134, 154, 1),
};
const SELVI_MOUTH: Record<Mood, string> = {
  idle: `<path d="M97 182 Q110 197 123 182 Q110 189 97 182 Z" fill="#b8344a" stroke="${MOUTH}" stroke-width="2.4" stroke-linejoin="round"/>`,
  cheer: `<path d="M93 180 Q110 207 127 180 Q110 185 93 180 Z" fill="${MOUTH}" ${ol(3)}/><path d="M96.5 181.6 Q110 185.6 123.5 181.6 L121.6 186.6 Q110 189.6 98.4 186.6 Z" fill="#fff"/><path d="M101.5 196.5 Q110 189.5 118.5 196.5 Q110 202 101.5 196.5 Z" fill="${TONGUE}"/>`,
  oops: `<ellipse cx="110" cy="189" rx="6.4" ry="7.4" fill="${MOUTH}" ${ol(3)}/><path d="M106 192 Q110 189 114 192" stroke="${TONGUE}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
};
const SELVI_EXTRA: Record<Mood, string> = {
  idle: "",
  cheer: sparkle(26, 104, 11) + sparkle(40, 134, 6.5),
  oops: sweat(170, 118),
};

function selviBody(mood: Mood): string {
  return `<defs>${silver("selvi")}${iris("selvi")}<pattern id="selvi-check" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#fff" opacity=".22"/><rect x="6" y="6" width="6" height="6" fill="#fff" opacity=".22"/></pattern></defs>
<ellipse cx="110" cy="428" rx="64" ry="9" fill="#000" opacity=".2"/>
<path d="M52 150 Q50 92 110 86 Q170 92 168 150 Q170 188 158 204 Q148 212 142 198 L144 170 L76 170 L78 198 Q72 212 62 204 Q50 188 52 150 Z" fill="${S_HAIR}" ${ol()}/>
<path d="M78 340 L106 340 L104 408 L80 408 Z" fill="#363b49" ${ol()}/><path d="M78 340 L106 340 L104 408 L80 408 Z" fill="url(#selvi-check)"/>
<path d="M114 340 L142 340 L140 408 L116 408 Z" fill="#363b49" ${ol()}/><path d="M114 340 L142 340 L140 408 L116 408 Z" fill="url(#selvi-check)"/>
<path d="M70 412 Q70 400 86 400 L102 400 Q108 400 108 410 L108 414 Q108 421 100 421 L76 421 Q70 421 70 415 Z" fill="#22242e" ${ol()}/>
<path d="M112 410 Q112 400 118 400 L134 400 Q150 400 150 412 L150 415 Q150 421 144 421 L120 421 Q112 421 112 414 Z" fill="#22242e" ${ol()}/>
${line("M78 405 Q86 402 94 403 M120 403 Q128 402 136 405", "#fff", 2.4, ` opacity=".45"`)}
<path d="M98 190 L122 190 L124 218 L96 218 Z" fill="${S_SKIN_SH}" ${ol(3)}/>
<path d="M66 236 Q70 214 96 208 L124 208 Q150 214 154 236 L162 342 Q164 358 148 358 L72 358 Q56 358 58 342 Z" fill="${COAT}" ${ol()}/>
<path d="M68 236 Q72 218 92 211 L94 216 Q80 224 78 246 L74 356 L72 356 Q58 356 59.5 342 Z" fill="${COAT_SH}"/>
<path d="M59 338 L161 338 L162.5 346 Q163 356 148 356 L72 356 Q57 356 58 346 Z" fill="${COAT_SH}" opacity=".7"/>
${line("M120 224 Q125 290 122 356", "#cbd3de", 3)}
<g fill="#d5dce6" ${ol(2.2)}><circle cx="98" cy="254" r="5"/><circle cx="136" cy="254" r="5"/><circle cx="98" cy="284" r="5"/><circle cx="136" cy="284" r="5"/><circle cx="98" cy="314" r="5"/><circle cx="136" cy="314" r="5"/></g>
<path d="M86 205 Q110 228 134 205 L136 218 Q110 244 84 218 Z" fill="${ORANGE}" ${ol()}/>
<path d="M102 230 L110 258 L120 230 Q111 237 102 230 Z" fill="${ORANGE_SH}" ${ol(3)}/>
${line("M92 216 Q110 232 128 216", "#ffb070", 2.4)}
<path d="M70 222 Q46 232 40 270 Q38 290 62 306 L78 290 Q60 280 62 268 Q66 252 82 248 Z" fill="${COAT}" ${ol()}/>
<path d="M62 268 Q60 280 78 290 L71 298 Q51 287 51 270 Z" fill="${COAT_SH}"/>
<path d="M57 300 L72 285 L81 294 L66 309 Z" fill="${ORANGE}" ${ol(3)}/>
${fist(77, 305, S_SKIN, S_CREASE, false)}
<path d="M144 222 Q168 216 178 180 L203 187 Q193 236 158 256 Z" fill="${COAT}" ${ol()}/>
<path d="M156 250 Q184 232 197 187 L203 187 Q193 236 158 256 Z" fill="${COAT_SH}"/>
<path d="M175 176 L205 184 L202 197 L172 189 Z" fill="${ORANGE}" ${ol(3)}/>
<path d="M189 184 L185 76" stroke="${OL}" stroke-width="9" stroke-linecap="round"/><path d="M189 184 L185 76" stroke="#aab5c1" stroke-width="4.4" stroke-linecap="round"/>
<path d="M183 72 Q185 98 200 98 Q215 98 217 72 Z" fill="url(#selvi-silver)" ${ol(3)}/>
<ellipse cx="200" cy="72" rx="17" ry="4.5" fill="#c3ccd6" ${ol(2.5)}/>
${line("M189 79 Q191 90 197 93", "#fff", 2.6, ` opacity=".9"`)}
${fist(188, 166, S_SKIN, S_CREASE, true)}
<ellipse cx="57" cy="152" rx="10" ry="12.5" fill="${S_SKIN}" ${ol()}/><ellipse cx="163" cy="152" rx="10" ry="12.5" fill="${S_SKIN}" ${ol()}/>
${line("M60 146 q-5 5 0 11 M160 146 q5 5 0 11", S_CREASE, 2.4)}
<path d="M56 142 Q56 94 110 94 Q164 94 164 142 Q164 196 110 203 Q56 196 56 142 Z" fill="${S_SKIN}" ${ol()}/>
<path d="M150 112 Q166 142 158 176 Q147 196 122 202 Q150 184 152 150 Q154 128 150 112 Z" fill="#000" opacity=".09"/>
<path d="M58 128 Q66 112 80 120 Q96 128 112 120 Q130 112 142 116 Q158 118 162 130 L162 140 Q154 126 140 124 Q128 122 112 128 Q94 136 80 128 Q66 122 58 138 Z" fill="#000" opacity=".1"/>
<circle cx="57" cy="166" r="3" fill="${GOLD}" ${ol(1.6)}/><path d="M49 178 Q57 164 65 178 Z" fill="${GOLD}" ${ol(2)}/><g fill="${GOLD_SH}"><circle cx="51" cy="181.5" r="2"/><circle cx="57" cy="183" r="2"/><circle cx="63" cy="181.5" r="2"/></g>
<circle cx="163" cy="166" r="3" fill="${GOLD}" ${ol(1.6)}/><path d="M155 178 Q163 164 171 178 Z" fill="${GOLD}" ${ol(2)}/><g fill="${GOLD_SH}"><circle cx="157" cy="181.5" r="2"/><circle cx="163" cy="183" r="2"/><circle cx="169" cy="181.5" r="2"/></g>
<path d="M54 138 Q52 102 110 98 Q168 102 166 138 Q160 117 142 113 Q130 122 112 117 Q96 126 80 117 Q66 119 54 138 Z" fill="${S_HAIR}" ${ol()}/>
<path d="M55 134 Q50 166 61 188 Q66 166 67 146 Z" fill="${S_HAIR}" ${ol(3)}/><path d="M165 134 Q170 166 159 188 Q154 166 153 146 Z" fill="${S_HAIR}" ${ol(3)}/>
${line("M70 112 Q88 104 106 106 M120 106 Q136 106 148 114", S_HAIR_HI, 3.6, ` opacity=".85"`)}
<path d="M58 115 Q110 101 162 115 L160 89 Q110 77 60 89 Z" fill="#eef2f7" ${ol()}/>
${line("M76 88 L77 111 M93 85 L93 108 M110 83 L110 106 M127 85 L127 108 M144 88 L143 111", "#cdd6e1", 2.4)}
<path d="M60 91 Q36 76 54 52 Q52 24 84 26 Q96 2 124 14 Q154 6 162 34 Q188 50 164 89 Q110 79 60 91 Z" fill="#ffffff" ${ol()}/>
<path d="M63 88 Q60 73 78 73 Q92 63 108 73 Q124 63 140 73 Q158 69 162 86 Q110 77 63 88 Z" fill="#e3e9f2"/>
${line("M84 32 Q87 52 80 70 M124 20 Q122 46 116 70 M157 42 Q150 58 146 72", "#d3dbe6", 3)}
${line("M66 52 Q66 38 80 36", "#fff", 4)}
<circle cx="110" cy="133" r="3.8" fill="#d6183f" ${ol(1.4)}/><circle cx="109" cy="131.8" r="1.1" fill="#fff" opacity=".8"/>
${moodPart("brows", SELVI_BROWS[mood])}
${moodPart("eyes", SELVI_EYES[mood])}
${line("M108.5 165 Q114 173 106 175.5", S_CREASE, 2.6)}<circle cx="104.5" cy="172.6" r="1.9" fill="#ffe08a" ${ol(0.8)}/>
<ellipse cx="73" cy="175" rx="10" ry="6" fill="${BLUSH}" opacity=".3"/><ellipse cx="147" cy="175" rx="10" ry="6" fill="${BLUSH}" opacity=".3"/>
${moodPart("mouth", SELVI_MOUTH[mood])}
${moodPart("extra", SELVI_EXTRA[mood])}`;
}

/** Selvi at full length. Natural size 220 × 440. */
export const selvi = (mood: Mood = "idle"): Piece => piece("selvi", [0, 0, 220, 440], selviBody(mood));
/** Selvi, head and shoulders (toque, ladle and earrings stay in). Natural size 210 × 250. */
export const selviBust = (mood: Mood = "idle"): Piece => piece("selvi", [10, 0, 210, 250], selviBody(mood));

/* ───────── RAVI the waiter (front, tray up, towel on the arm): 220 × 430 ───────── */

const R_SKIN = "#a86a42", R_SKIN_SH = "#8a5232", R_CREASE = "#6a3a20", R_HAIR = "#1c1620", R_HAIR_HI = "#55557a";
const WAIST = "#8d1c3d", WAIST_SH = "#6a1230", WAIST_HI = "#b4375e";

const RAVI_BROWS: Record<Mood, string> = {
  idle: line("M62 130 Q74 122 88 127 M104 127 Q118 122 130 130", R_HAIR, 5.6),
  cheer: line("M62 124 Q74 114 88 120 M104 120 Q118 114 130 124", R_HAIR, 5.6),
  oops: line("M62 132 Q76 130 88 121 M104 121 Q116 130 130 132", R_HAIR, 5.6),
};
const RAVI_EYES: Record<Mood, string> = {
  idle: eyeOpen("ravi", 75, 151, 0) + eyeOpen("ravi", 117, 151, 0),
  cheer: eyeClosed(75, 153, 0) + eyeClosed(117, 153, 0),
  oops: eyeOpen("ravi", 75, 151, 0) + eyeOpen("ravi", 117, 151, 0),
};
const RAVI_MOUTH: Record<Mood, string> = {
  idle: line("M85 184 Q96 194 107 184", OL, 3.6),
  cheer: `<path d="M81 182 Q96 207 111 182 Q96 186 81 182 Z" fill="${MOUTH}" ${ol(3)}/><path d="M84.4 183.5 Q96 187.2 107.6 183.5 L105.8 188.4 Q96 191 86.2 188.4 Z" fill="#fff"/><path d="M88.5 197.5 Q96 191 103.5 197.5 Q96 202.5 88.5 197.5 Z" fill="${TONGUE}"/>`,
  oops: `<ellipse cx="96" cy="190" rx="6" ry="7" fill="${MOUTH}" ${ol(3)}/><path d="M92.4 193 Q96 190 99.6 193" stroke="${TONGUE}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
};
const RAVI_EXTRA: Record<Mood, string> = {
  idle: "",
  cheer: sparkle(18, 104, 11) + sparkle(30, 76, 6.5),
  oops: sweat(30, 112),
};

function raviBody(mood: Mood): string {
  return `<defs>${silver("ravi")}${iris("ravi")}</defs>
<ellipse cx="100" cy="420" rx="66" ry="9" fill="#000" opacity=".2"/>
<path d="M70 330 L96 330 L94 398 L72 398 Z" fill="#262532" ${ol()}/><path d="M104 330 L130 330 L128 398 L106 398 Z" fill="#262532" ${ol()}/>
${line("M84 340 L83 392 M117 340 L117 392", "#42415a", 2.6)}
<path d="M62 406 Q62 395 78 395 L94 395 Q100 395 100 405 L100 410 Q100 417 92 417 L68 417 Q62 417 62 411 Z" fill="#15141a" ${ol()}/>
<path d="M104 405 Q104 395 110 395 L124 395 Q140 395 140 406 L140 411 Q140 417 134 417 L110 417 Q104 417 104 410 Z" fill="#15141a" ${ol()}/>
${line("M70 401 Q77 398 85 399 M112 399 Q120 398 128 401", "#fff", 2.4, ` opacity=".55"`)}
<path d="M84 186 L108 186 L110 212 L82 212 Z" fill="${R_SKIN_SH}" ${ol(3)}/>
<path d="M52 232 Q56 210 82 204 L110 204 Q136 210 140 232 L146 330 Q148 344 132 344 L60 344 Q44 344 46 330 Z" fill="${COAT}" ${ol()}/>
<path d="M54 236 Q58 214 80 207 L96 262 L112 207 Q134 214 138 236 L144 328 Q146 340 134 342 L96 352 L58 342 Q46 340 48 328 Z" fill="${WAIST}" ${ol()}/>
<path d="M55.5 236 Q59 216 79 209 L82 218 Q67 226 65 246 L62 341 L58 341 Q47.5 339 49.5 328 Z" fill="${WAIST_SH}"/>
${line("M84 214 L96 250 L108 214", WAIST_HI, 3, ` opacity=".75"`)}
<g fill="${GOLD}" ${ol(2)}><circle cx="96" cy="277" r="4.8"/><circle cx="96" cy="299" r="4.8"/><circle cx="96" cy="321" r="4.8"/></g>
<g fill="#fff" opacity=".8"><circle cx="94.6" cy="275.6" r="1.3"/><circle cx="94.6" cy="297.6" r="1.3"/><circle cx="94.6" cy="319.6" r="1.3"/></g>
${line("M110 300 L127 297.5", "#4f0c22", 3.2)}<path d="M113 299.4 L116 291 L122 290.5 L124 298 Z" fill="#fff" ${ol(2)}/>
<path d="M84 203 L96 216 L90 225 L79 210 Z" fill="#fff" ${ol(2.5)}/><path d="M108 203 L96 216 L102 225 L113 210 Z" fill="#fff" ${ol(2.5)}/>
<path d="M96 219 L79 210 L79 229 Z" fill="#1d1b24" ${ol(2.5)}/><path d="M96 219 L113 210 L113 229 Z" fill="#1d1b24" ${ol(2.5)}/><circle cx="96" cy="219.5" r="4.6" fill="#33303f" ${ol(2)}/>
<path d="M56 224 Q36 232 32 270 L30 300 L52 302 L54 272 Q56 258 68 250 Z" fill="${COAT}" ${ol()}/>
<path d="M41 262 Q38 280 38 300 L30 300 L32 270 Q34 254 42 244 Z" fill="${COAT_SH}"/>
<path d="M29 297 L53 299 L52.5 310 L28.5 308 Z" fill="#fff" ${ol(2.5)}/><circle cx="41" cy="303.5" r="2.4" fill="${GOLD}"/>
${fist(41, 318, R_SKIN, R_CREASE, true)}
<path d="M23 266 Q40 256 59 266 L56 312 Q50 306 44 313 Q37 306 30 312 Q25 307 21 310 Z" fill="#fff" ${ol(3)}/>
<path d="M23 266 Q30 262 36 262 L33 309 Q30 310 30 312 Q25 307 21 310 Z" fill="${COAT_SH}" opacity=".8"/>
${line("M22.5 292 Q40 290 57.4 295 M22.2 299 Q40 297 57 302", "#d6304a", 2.6)}
<path d="M132 222 Q156 218 164 194 L189 200 Q183 240 146 258 Z" fill="${COAT}" ${ol()}/>
<path d="M144 252 Q174 236 184 201 L189 200 Q183 240 146 258 Z" fill="${COAT_SH}"/>
<path d="M161 190 L191 197 L188 209 L158 202 Z" fill="#fff" ${ol(2.5)}/><circle cx="175" cy="200" r="2.4" fill="${GOLD}"/>
<path d="M162 186 Q164 174 178 174 Q192 174 194 184 Q190 192 176 192 Q164 192 162 186 Z" fill="${R_SKIN}" ${ol()}/>
${line("M170 176 L170 180 M177 175 L177 179 M184 176 L184 180", R_CREASE, 2)}
<ellipse cx="180" cy="171" rx="39" ry="7.5" fill="url(#ravi-silver)" ${ol(3)}/>
<path d="M146 169 Q148 128 180 125 Q212 128 214 169 Z" fill="url(#ravi-silver)" ${ol(3)}/>
<circle cx="180" cy="121" r="6.5" fill="#d4dbe3" ${ol(2.5)}/>
${line("M158 159 Q158 142 172 135", "#fff", 4.5, ` opacity=".95"`)}<circle cx="179" cy="133" r="2.4" fill="#fff"/>
${line("M150 168 Q180 173 210 168", "#8d99a6", 2)}
<ellipse cx="43" cy="150" rx="10" ry="12.5" fill="${R_SKIN}" ${ol()}/><ellipse cx="149" cy="150" rx="10" ry="12.5" fill="${R_SKIN}" ${ol()}/>
${line("M46 144 q-5 5 0 11 M146 144 q5 5 0 11", R_CREASE, 2.4)}
<path d="M42 140 Q42 92 96 92 Q150 92 150 140 Q150 192 96 198 Q42 192 42 140 Z" fill="${R_SKIN}" ${ol()}/>
<path d="M136 110 Q152 140 144 172 Q133 191 108 197 Q136 180 138 148 Q140 126 136 110 Z" fill="#000" opacity=".1"/>
<path d="M46 128 Q62 110 92 116 Q112 120 130 112 Q146 112 148 128 L148 136 Q140 122 128 122 Q112 128 92 124 Q64 120 46 138 Z" fill="#000" opacity=".11"/>
<path d="M44 134 Q36 100 58 84 Q74 70 96 70 Q122 60 142 72 Q160 86 153 134 Q149 114 136 108 Q118 113 100 106 Q80 100 64 110 Q52 118 44 134 Z" fill="${R_HAIR}" ${ol()}/>
<path d="M44 130 L50 128 L51 150 L45 152 Z" fill="${R_HAIR}" ${ol(2.4)}/><path d="M148 128 L152 130 L147 152 L141 150 Z" fill="${R_HAIR}" ${ol(2.4)}/>
<path d="M64 94 Q82 62 124 64 Q152 68 152 100 Q142 82 118 81 Q92 80 72 100 Z" fill="#2c2536" ${ol(2.6)}/>
${line("M64 94 Q59 102 57 114 M84 86 Q104 75 130 77 M98 95 Q116 89 138 94", "#3d3652", 2.4)}
${line("M100 70 Q124 64 140 74", R_HAIR_HI, 4, ` opacity=".9"`)}
${moodPart("brows", RAVI_BROWS[mood])}
${moodPart("eyes", RAVI_EYES[mood])}
${line("M95 158 Q101 167 92 169.5", R_CREASE, 2.6)}
<ellipse cx="60" cy="171" rx="9.5" ry="5.5" fill="${BLUSH}" opacity=".22"/><ellipse cx="132" cy="171" rx="9.5" ry="5.5" fill="${BLUSH}" opacity=".22"/>
<path d="M76 178 Q85 168 96 173 Q107 168 116 178 Q108 182 96 178.5 Q84 182 76 178 Z" fill="${R_HAIR}" ${ol(2.2)}/>
${moodPart("mouth", RAVI_MOUTH[mood])}
${moodPart("extra", RAVI_EXTRA[mood])}`;
}

/** Ravi at full length. Natural size 220 × 430. */
export const ravi = (mood: Mood = "idle"): Piece => piece("ravi", [0, 0, 220, 430], raviBody(mood));
/** Ravi, head and shoulders (the tray stays in). Natural size 210 × 200. */
export const raviBust = (mood: Mood = "idle"): Piece => piece("ravi", [10, 56, 210, 200], raviBody(mood));

/** Every finished people piece, so tests (and the harness) can walk them. */
export const ART = {
  ravi_idle: ravi("idle"), ravi_cheer: ravi("cheer"), ravi_oops: ravi("oops"),
  ravi_bust_idle: raviBust("idle"), ravi_bust_cheer: raviBust("cheer"), ravi_bust_oops: raviBust("oops"),
  selvi_idle: selvi("idle"), selvi_cheer: selvi("cheer"), selvi_oops: selvi("oops"),
  selvi_bust_idle: selviBust("idle"), selvi_bust_cheer: selviBust("cheer"), selvi_bust_oops: selviBust("oops"),
} satisfies Record<string, Piece>;
