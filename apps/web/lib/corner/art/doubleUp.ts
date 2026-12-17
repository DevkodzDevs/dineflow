/**
 * Double Up's art (look): the plates' colour ramp and the little pictures on the big ones. The only file that holds Double Up's tile
 * colours (a colour literal lives under `lib/corner/art/` only). Never imported by the Corner page chunk.
 *
 * Every plate value has a face (a top and bottom colour), a rim (the 4 px lip under the card, like the HUD buttons) and an ink that
 * holds 4.5:1 on both stops (`doubleUp.test.ts` in this folder computes it). The ramp walks round the colour wheel — ice, mint, sky,
 * blue, violet, magenta, rose, chilli red — and then goes to gold for the big plates, so a glance tells the value. It is deliberately
 * not the beige-and-orange of the well-known puzzle.
 *
 * Plates from 64 up carry a small picture: a dish from `food.ts` (dosa, biryani, a curry bowl, gulab jamun, chilli chicken) and, from
 * 2048, a chef's crown drawn here. The number is DOM text over the card, never part of a picture.
 */
import { linear, piece, type Piece } from "./svg";
import { ART as FOOD } from "./food";

export type Face = { a: string; b: string; rim: string; ink: string };

/** The ramp, by value. Values past the last key use the last face. */
export const FACES: Record<number, Face> = {
  2: { a: "#f4fbff", b: "#cfe8fa", rim: "#8fb7d6", ink: "#1f3b5c" },
  4: { a: "#d6f7e8", b: "#9be3c4", rim: "#5fb996", ink: "#0e4231" },
  8: { a: "#a8ecff", b: "#4fcdf0", rim: "#1f95bb", ink: "#053247" },
  16: { a: "#a9c4ff", b: "#6f9bf7", rim: "#3563c9", ink: "#0a1d4f" },
  32: { a: "#cbb8ff", b: "#9a7bf2", rim: "#6244c4", ink: "#1a0a52" },
  64: { a: "#f7b3f4", b: "#dc6ad9", rim: "#a53aa2", ink: "#3a0839" },
  128: { a: "#ffb3c8", b: "#f56b8f", rim: "#b8305a", ink: "#470a1b" },
  256: { a: "#ffa89c", b: "#f06a58", rim: "#b53425", ink: "#450b05" },
  512: { a: "#ffe887", b: "#ffc934", rim: "#c98c00", ink: "#4a2c00" },
  1024: { a: "#fff09a", b: "#ffb81f", rim: "#b87800", ink: "#3e2400" },
  2048: { a: "#fff8c2", b: "#ffd23f", rim: "#c99200", ink: "#3a2200" },
  4096: { a: "#c4fff3", b: "#4fe3c4", rim: "#1c9c86", ink: "#04372f" },
};
export const FACE_VALUES = Object.keys(FACES).map(Number).sort((x, y) => x - y);

/** The face for a plate value (a value beyond the table wears the last face). */
export const faceOf = (v: number): Face => FACES[v] ?? FACES[FACE_VALUES[Math.min(FACE_VALUES.length - 1, Math.max(0, Math.round(Math.log2(Math.max(2, v))) - 1))]];

/** The custom properties a plate card reads (`--du-a`, `--du-b`, `--du-rim`, `--du-ink`). */
export function faceVars(v: number): Record<string, string> {
  const f = faceOf(v);
  return { "--du-a": f.a, "--du-b": f.b, "--du-rim": f.rim, "--du-ink": f.ink };
}

/** A chef's crown: the picture on the plates from 2048. Natural size 120 × 120. */
export const CROWN: Piece = piece("crown", [0, 0, 120, 120], `<defs>${linear("crown-gold", [[0, "#ffe27a"], [1, "#e09a00"]])}</defs>
<path d="M18 92 L12 42 L38 62 L60 28 L82 62 L108 42 L102 92 Z" fill="url(#crown-gold)" stroke="#9a6200" stroke-width="4" stroke-linejoin="round"/>
<rect x="18" y="90" width="84" height="14" rx="5" fill="#ffc933" stroke="#9a6200" stroke-width="4"/>
<circle cx="12" cy="40" r="7" fill="#ff5d73" stroke="#9a6200" stroke-width="3"/><circle cx="108" cy="40" r="7" fill="#ff5d73" stroke="#9a6200" stroke-width="3"/>
<circle cx="60" cy="26" r="8" fill="#4cc9ff" stroke="#9a6200" stroke-width="3"/>
<circle cx="40" cy="97" r="3.5" fill="#fff"/><circle cx="60" cy="97" r="3.5" fill="#fff"/><circle cx="80" cy="97" r="3.5" fill="#fff"/>`);

/** The picture on a plate, from 64 up; none below. */
const ICONS: Record<number, Piece> = {
  64: FOOD.dosa,
  128: FOOD.biryani,
  256: FOOD.paneer,
  512: FOOD.jamun,
  1024: FOOD.c65,
  2048: CROWN,
};
export function iconOf(v: number): Piece | null {
  if (v < 64) return null;
  return ICONS[v] ?? CROWN;
}

/** Every piece this file draws, so a test can walk them. */
export const ART = { crown: CROWN } satisfies Record<string, Piece>;

/** The tray's world, set inline on the game's root (the palette's world groups are the frame's): felt behind, a dark tray with deeper wells. */
export const TRAY_VARS: Record<string, string> = {
  "--g-felt-1": "#1f9d6a",
  "--g-felt-2": "#0a3d2c",
  "--g-tray": "#0a3326",
  "--g-tray-edge": "#062319",
  "--g-well": "#14543e",
  "--g-spark": "#ffe27a",
};
