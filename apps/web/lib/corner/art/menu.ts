/**
 * Menu Master's world (look, T7): the quiz stage around Ravi (people.ts) and the dish card. Each piece is a self-contained SVG document
 * (rules checked by `gameArt.test.ts`); no words in any of them — "₹?", the question and the prices are DOM text. Never imported by the
 * page chunk.
 *
 *  - `beam`      one spotlight beam, narrow at the top and wide at the bottom, fading out (300 × 800); mirrored with CSS for the second;
 *  - `curtain`   a stage curtain with its gold trim and tassel, for the left edge (120 × 600); mirrored for the right;
 *  - `podium`    the pink platform Ravi stands on (340 × 150);
 *  - `confetti`  a static scatter of confetti on the stage (600 × 400);
 *  - `burst`     the ring of confetti that pops around the card on a right answer (400 × 300).
 */
import { linear, piece, type Piece } from "./svg";

/** A spotlight beam: a white trapezoid that is brightest at the lamp and gone by the floor. */
export const beam = (): Piece => piece("mbeam", [0, 0, 300, 800], `<defs>${linear("mbeam-g", [[0, "#ffffff", 0.5], [0.55, "#ffffff", 0.16], [1, "#ffffff", 0]])}</defs>
<path d="M112 0 L188 0 L300 800 L0 800 Z" fill="url(#mbeam-g)"/>`);

/** The left curtain: deep folds, a gold swag at the top and a tassel. */
export const curtain = (): Piece => piece("mcurtain", [0, 0, 120, 600], `<defs>
${linear("mcurtain-g", [[0, "#14566a"], [0.5, "#2a9bb0"], [1, "#0f4455"]], 1, 0)}
${linear("mcurtain-fade", [[0, "#0b2a36", 0], [1, "#0b2a36", 0.55]])}
</defs>
<path d="M0 0 H92 Q104 120 84 240 Q70 360 96 470 Q104 540 84 600 H0 Z" fill="url(#mcurtain-g)"/>
<path d="M22 0 Q34 200 14 380 Q4 500 18 600 M52 0 Q66 180 44 360 Q32 480 46 600" stroke="#0a3140" stroke-width="5" fill="none" opacity=".55"/>
<path d="M36 0 Q48 180 28 360 Q18 480 32 600 M68 0 Q80 180 58 360 Q46 480 60 600" stroke="#6ad0e0" stroke-width="3" fill="none" opacity=".45"/>
<path d="M0 0 H116 Q112 22 92 26 Q60 34 40 50 Q18 60 0 56 Z" fill="#ffd23f" stroke="#c98a00" stroke-width="3" stroke-linejoin="round"/>
<path d="M10 10 H100" stroke="#fff3b0" stroke-width="4" stroke-linecap="round" opacity=".8"/>
<path d="M84 470 L84 498" stroke="#c98a00" stroke-width="4"/>
<circle cx="84" cy="504" r="9" fill="#ffd23f" stroke="#c98a00" stroke-width="3"/>
<path d="M76 512 L74 548 M84 514 L84 552 M92 512 L94 548" stroke="#ffd23f" stroke-width="4" stroke-linecap="round"/>
<rect width="120" height="600" fill="url(#mcurtain-fade)"/>`);

/** The platform Ravi stands on: a pink block with a yellow top and a darker front edge. */
export const podium = (): Piece => piece("mpodium", [0, 0, 340, 150], `<defs>${linear("mpodium-pink", [[0, "#ff5c97"], [1, "#e0286f"]])}</defs>
<path d="M28 34 L312 34 L340 150 L0 150 Z" fill="url(#mpodium-pink)"/>
<path d="M28 34 L312 34 L316 52 L24 52 Z" fill="#ffd23f"/>
<path d="M32 34 L308 34" stroke="#fff3b0" stroke-width="3" stroke-linecap="round" opacity=".9"/>
<path d="M24 52 L316 52" stroke="#c98a00" stroke-width="2.5" opacity=".5"/>
<path d="M18 150 L52 52 M322 150 L288 52" stroke="#ff9dc2" stroke-width="3" opacity=".5"/>`);

const COLOURS = ["#ffd23f", "#4cc9ff", "#ff5c97", "#b794ff", "#7cf0a6"];

/** Deterministic confetti: no random number at import, so the same string every build. Dots, bars and little triangles. */
function confettiBody(w: number, h: number, n: number, seed: number): string {
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const x = Math.round(rnd() * w), y = Math.round(rnd() * h), c = COLOURS[i % COLOURS.length], k = i % 3;
    const rot = Math.round(rnd() * 180);
    if (k === 0) out.push(`<circle cx="${x}" cy="${y}" r="${3 + Math.round(rnd() * 3)}" fill="${c}"/>`);
    else if (k === 1) out.push(`<rect x="${x - 7}" y="${y - 2.5}" width="14" height="5" rx="2.5" fill="${c}" transform="rotate(${rot} ${x} ${y})"/>`);
    else out.push(`<path d="M${x} ${y - 7} L${x + 6} ${y + 5} L${x - 6} ${y + 5} Z" fill="${c}" transform="rotate(${rot} ${x} ${y})"/>`);
  }
  return out.join("");
}

export const confetti = (): Piece => piece("mconfetti", [0, 0, 600, 400], `<g opacity=".85">${confettiBody(600, 400, 34, 7)}</g>`);
export const burst = (): Piece => piece("mburst", [0, 0, 400, 300], confettiBody(400, 300, 30, 29));

/** Every finished piece, so tests (and the harness) can walk them. */
export const ART = {
  beam: beam(), curtain: curtain(), podium: podium(), confetti: confetti(), burst: burst(),
} satisfies Record<string, Piece>;
