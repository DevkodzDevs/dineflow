/**
 * Kitchen Rush's world (look, T6): the pieces of the pass that are not a person (Selvi is in people.ts) and not a dish (food.ts).
 * Each is a self-contained SVG document with its own ids (`art.test`-style rules, checked by `gameArt.test.ts`); no words in any of them —
 * the ticket's header, the dish names and the hint are DOM text over the art. Never imported by the page chunk.
 *
 *  - `tile`     one repeat of the subway-tile wall (96 × 48), used as a CSS background that repeats;
 *  - `lamp`     a heat lamp on its cord with its warm cone of light drawn into the art (240 × 340);
 *  - `tear`     the torn edge under a paper ticket (24 × 8, repeated along the ticket's bottom);
 *  - `rim(i)`   an empty round plate seen from above, six rim colours (120 × 120): the dish photo sits in the well;
 *  - `heart`, `heartLost`, `flame`   the lives and the combo;
 *  - `pot`, `steam`   a stockpot on the counter and the steam over it; `shelf`, `rack`, `clock`   the wall.
 */
import { linear, piece, type Piece } from "./svg";

/* ───────── the wall ───────── */

/** Subway tiles: two rows, the lower one shifted by half a tile, grout between. A repeat is 96 × 48. */
export const tile = (): Piece => piece("ktile", [0, 0, 96, 48], `<defs>${linear("ktile-face", [[0, "#3aa7a1"], [1, "#2f8f8a"]])}</defs>
<rect width="96" height="48" fill="#267873"/>
<g fill="url(#ktile-face)">
<rect x="2" y="2" width="44" height="20" rx="4"/><rect x="50" y="2" width="44" height="20" rx="4"/>
<rect x="26" y="26" width="44" height="20" rx="4"/><rect x="-22" y="26" width="44" height="20" rx="4"/><rect x="74" y="26" width="44" height="20" rx="4"/>
</g>
<g fill="#5cc4bc" opacity=".55">
<rect x="6" y="4" width="36" height="3" rx="1.5"/><rect x="54" y="4" width="36" height="3" rx="1.5"/>
<rect x="30" y="28" width="36" height="3" rx="1.5"/><rect x="-18" y="28" width="36" height="3" rx="1.5"/><rect x="78" y="28" width="36" height="3" rx="1.5"/>
</g>`);

/** A heat lamp: cord, dome shade, a bulb and a cone of warm light that fades to nothing at the bottom. 240 × 340. */
export const lamp = (): Piece => piece("klamp", [0, 0, 240, 340], `<defs>
${linear("klamp-cone", [[0, "#ffe7a3", 0.62], [0.5, "#ffd27a", 0.22], [1, "#ffd27a", 0]])}
${linear("klamp-shade", [[0, "#4b5563"], [1, "#1f2937"]])}
<radialGradient id="klamp-bulb" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.6" stop-color="#ffe08a"/><stop offset="1" stop-color="#ffcf70" stop-opacity="0"/></radialGradient>
</defs>
<path d="M92 104 L148 104 L240 340 L0 340 Z" fill="url(#klamp-cone)"/>
<rect x="118" y="0" width="4" height="52" fill="#1f2937"/>
<rect x="110" y="48" width="20" height="14" rx="4" fill="#374151"/>
<path d="M62 104 Q62 56 120 56 Q178 56 178 104 Z" fill="url(#klamp-shade)"/>
<path d="M76 98 Q80 70 112 64" stroke="#9ca3af" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>
<rect x="56" y="100" width="128" height="9" rx="4.5" fill="#111827"/>
<ellipse cx="120" cy="112" rx="26" ry="14" fill="url(#klamp-bulb)"/>
<ellipse cx="120" cy="109" rx="14" ry="7" fill="#fffbe6"/>`);

/** The torn bottom edge of a paper ticket; repeat it along x. Tips down. */
export const tear = (): Piece => piece("ktear", [0, 0, 24, 8], `<path d="M0 0 L6 8 L12 0 L18 8 L24 0 Z" fill="#fffdf4"/>`);

/* ───────── plates ───────── */

/** Six rim colours; a dish keeps its colour for the whole service. Colour is never the only cue — the dish name is always there. */
export const RIMS = ["#ff6b5e", "#38a8f5", "#f5b324", "#8b5cf6", "#ec4899", "#22b8a6"] as const;
export const RIM_COUNT = RIMS.length;

/** An empty round plate from above: a coloured rim, a white well, a soft shadow. 120 × 120. The photo goes in the well (radius 40 of 60). */
export const rim = (i: number): Piece => {
  const c = RIMS[((i % RIM_COUNT) + RIM_COUNT) % RIM_COUNT];
  const p = `krim${i}`;
  return piece(p, [0, 0, 120, 120], `<defs>${linear(`${p}-well`, [[0, "#ffffff"], [1, "#efe6d8"]])}${linear(`${p}-edge`, [[0, "#ffffff", 0.55], [1, "#000000", 0.12]])}</defs>
<ellipse cx="60" cy="66" rx="55" ry="52" fill="#000" opacity=".16"/>
<circle cx="60" cy="60" r="56" fill="${c}"/>
<circle cx="60" cy="60" r="56" fill="url(#${p}-edge)"/>
<circle cx="60" cy="60" r="46" fill="#fffdf4"/>
<circle cx="60" cy="60" r="43" fill="url(#${p}-well)" stroke="#e4d8c4" stroke-width="2"/>
<path d="M22 44 Q30 24 52 16" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".6"/>`);
};

/* ───────── lives and combo ───────── */

export const heart = (): Piece => piece("kheart", [0, 0, 32, 30], `<defs>${linear("kheart-g", [[0, "#ff6b8a"], [1, "#e11d48"]])}</defs>
<path d="M16 28 C4 19 1 12 1 8 C1 4 4 1 8 1 C11.5 1 14.5 3 16 6 C17.5 3 20.5 1 24 1 C28 1 31 4 31 8 C31 12 28 19 16 28 Z" fill="url(#kheart-g)" stroke="#9f1239" stroke-width="2" stroke-linejoin="round"/>
<path d="M7 8 Q8 5 11 5" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none" opacity=".75"/>`);

export const heartLost = (): Piece => piece("khlost", [0, 0, 32, 30], `<path d="M16 28 C4 19 1 12 1 8 C1 4 4 1 8 1 C11.5 1 14.5 3 16 6 C17.5 3 20.5 1 24 1 C28 1 31 4 31 8 C31 12 28 19 16 28 Z" fill="#3b2a5e" stroke="#7c6aa8" stroke-width="2" stroke-dasharray="3 3" stroke-linejoin="round" opacity=".7"/>
<path d="M10 11 L22 20 M22 11 L10 20" stroke="#9d8cc4" stroke-width="2.5" stroke-linecap="round"/>`);

export const flame = (): Piece => piece("kflame", [0, 0, 28, 34], `<defs>${linear("kflame-g", [[0, "#ffd23f"], [1, "#ff5a1f"]])}</defs>
<path d="M14 1 C16 9 25 12 25 22 C25 29 20 33 14 33 C8 33 3 29 3 22 C3 17 6 14 8 11 C8 15 10 17 12 17 C11 11 12 6 14 1 Z" fill="url(#kflame-g)" stroke="#b83a00" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M14 18 C16 22 19 23 19 27 C19 30 17 31 14 31 C11 31 9 30 9 27 C9 23 13 22 14 18 Z" fill="#fff3b0"/>`);

/* ───────── the counter and the wall ───────── */

/** A stockpot with a lid, steel with a coloured band. 160 × 120. */
export const pot = (): Piece => piece("kpot", [0, 0, 160, 120], `<defs>${linear("kpot-steel", [[0, "#f4f7fa"], [0.5, "#cfd6de"], [1, "#98a3af"]], 1, 0)}</defs>
<ellipse cx="80" cy="112" rx="66" ry="8" fill="#000" opacity=".2"/>
<rect x="14" y="52" width="132" height="58" rx="10" fill="url(#kpot-steel)" stroke="#7f8b97" stroke-width="2"/>
<rect x="14" y="68" width="132" height="10" fill="#f5b324"/>
<path d="M14 52 Q80 38 146 52 L146 56 Q80 44 14 56 Z" fill="#aeb8c3"/>
<path d="M20 38 Q80 14 140 38 L146 54 L14 54 Z" fill="url(#kpot-steel)" stroke="#7f8b97" stroke-width="2" stroke-linejoin="round"/>
<circle cx="80" cy="22" r="7" fill="#374151"/>
<path d="M8 74 Q-2 74 2 86 M152 74 Q162 74 158 86" stroke="#4b5563" stroke-width="7" stroke-linecap="round" fill="none"/>
<path d="M28 60 L28 100" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".65"/>`);

/** Steam: three wisps, white, soft. 120 × 120. It is shown as one box that rises and fades. */
export const steam = (): Piece => piece("ksteam", [0, 0, 120, 120], `<g fill="none" stroke="#fff" stroke-linecap="round" stroke-width="9" opacity=".7">
<path d="M30 112 Q14 92 30 72 Q46 52 30 32 Q22 20 28 8"/>
<path d="M60 116 Q44 94 60 72 Q76 50 60 28"/>
<path d="M92 112 Q108 92 92 72 Q76 52 92 32 Q100 20 94 8"/>
</g>`);

/** A wall shelf: a plank on two brackets with three spice jars and a small pan. 300 × 130. */
export const shelf = (): Piece => piece("kshelf", [0, 0, 300, 130], `<defs>${linear("kshelf-wood", [[0, "#c98b4f"], [1, "#8a5528"]])}</defs>
<rect x="10" y="100" width="280" height="16" rx="5" fill="url(#kshelf-wood)" stroke="#5f3a18" stroke-width="2"/>
<path d="M40 116 L40 130 L70 116 Z M230 116 L230 130 L260 116 Z" fill="#5f3a18"/>
<rect x="24" y="44" width="46" height="56" rx="9" fill="#ffd9a0" stroke="#b07a2e" stroke-width="2.5"/><rect x="30" y="34" width="34" height="12" rx="4" fill="#8a5528"/><rect x="32" y="60" width="30" height="22" rx="4" fill="#e2561b"/>
<rect x="82" y="34" width="46" height="66" rx="9" fill="#d9fbe0" stroke="#4f9a68" stroke-width="2.5"/><rect x="88" y="24" width="34" height="12" rx="4" fill="#8a5528"/><rect x="90" y="56" width="30" height="30" rx="4" fill="#3fa34d"/>
<rect x="140" y="48" width="46" height="52" rx="9" fill="#fff1c9" stroke="#c9a02e" stroke-width="2.5"/><rect x="146" y="38" width="34" height="12" rx="4" fill="#8a5528"/><rect x="148" y="64" width="30" height="20" rx="4" fill="#f5b324"/>
<path d="M206 100 L206 70 Q206 62 214 62 L262 62 Q270 62 270 70 L270 100 Z" fill="#9aa5b1" stroke="#5f6b78" stroke-width="2.5"/><path d="M270 74 L292 70" stroke="#5f6b78" stroke-width="6" stroke-linecap="round"/>`);

/** A rail of hanging tools: a ladle, a whisk and a spatula. 200 × 150. */
export const rack = (): Piece => piece("krack", [0, 0, 200, 150], `<rect x="6" y="8" width="188" height="9" rx="4.5" fill="#cfd6de" stroke="#7f8b97" stroke-width="2"/>
<g stroke="#7f8b97" stroke-width="2.5" stroke-linecap="round" fill="none"><path d="M40 17 L40 40"/><path d="M100 17 L100 40"/><path d="M160 17 L160 40"/></g>
<path d="M40 40 L40 100" stroke="#8a95a1" stroke-width="6" stroke-linecap="round"/><path d="M26 104 a14 14 0 1 0 28 0 z" fill="#cfd6de" stroke="#7f8b97" stroke-width="2.5"/>
<path d="M100 40 L100 80" stroke="#8a5528" stroke-width="8" stroke-linecap="round"/><path d="M100 82 Q82 112 100 138 Q118 112 100 82 Z M100 82 Q92 112 100 138 M100 82 Q108 112 100 138" fill="none" stroke="#8a95a1" stroke-width="3" stroke-linejoin="round"/>
<path d="M160 40 L160 84" stroke="#8a5528" stroke-width="8" stroke-linecap="round"/><rect x="144" y="84" width="32" height="40" rx="6" fill="#f5b324" stroke="#b07a2e" stroke-width="2.5"/><path d="M152 94 v22 M160 94 v22 M168 94 v22" stroke="#b07a2e" stroke-width="2.5"/>`);

/** A round wall clock; the hands are fixed (it is decoration, not a timer). 80 × 80. */
export const clock = (): Piece => piece("kclock", [0, 0, 80, 80], `<circle cx="40" cy="44" r="34" fill="#000" opacity=".16"/>
<circle cx="40" cy="40" r="36" fill="#f5b324" stroke="#b07a2e" stroke-width="3"/>
<circle cx="40" cy="40" r="29" fill="#fffdf4"/>
<g stroke="#3a2a1a" stroke-width="3" stroke-linecap="round"><path d="M40 15 V20 M40 60 V65 M15 40 H20 M60 40 H65"/></g>
<path d="M40 40 L40 24" stroke="#3a2a1a" stroke-width="4" stroke-linecap="round"/><path d="M40 40 L54 46" stroke="#3a2a1a" stroke-width="3" stroke-linecap="round"/><circle cx="40" cy="40" r="3.5" fill="#e11d48"/>`);

/** Every finished piece, so tests (and the harness) can walk them. */
export const ART = {
  tile: tile(), lamp: lamp(), tear: tear(),
  rim0: rim(0), rim1: rim(1), rim2: rim(2), rim3: rim(3), rim4: rim(4), rim5: rim(5),
  heart: heart(), heartLost: heartLost(), flame: flame(),
  pot: pot(), steam: steam(), shelf: shelf(), rack: rack(), clock: clock(),
} satisfies Record<string, Piece>;
