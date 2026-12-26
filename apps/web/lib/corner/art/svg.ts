/**
 * The art kit's one builder (Staff corner look, T2): a piece of art is a complete SVG document held as a string.
 *
 * Rules every piece keeps (`art.test.ts` enforces them on every piece in every art module):
 *  - its own `xmlns`, a numeric `viewBox` and numeric `width` / `height` (the drawing's natural size);
 *  - its own gradient / pattern ids, all starting with the piece's `prefix` + "-", so two pieces never share an id;
 *  - none of `<text>`, `<filter>`, `<image>`, `<foreignObject>`, `<style>`, `<script>`, and no link to anything outside the string.
 * Words and numbers are never part of art: they are DOM on top (design-system copy rule, whole-app Tamil and Hindi).
 *
 * A piece is shown as an `<img src="data:image/svg+xml…">` (`play/Art.tsx`) or rasterised once into an off-screen canvas (`sprite.ts`),
 * so each image has its own id space and the page carries no extra SVG nodes. This file is safe to import from the Corner page chunk
 * (it holds no art itself); the art modules (`people.ts`, `food.ts`, …) are not.
 */

/** One finished drawing: the SVG string, its natural size and the id prefix it owns. */
export type Piece = {
  /** The complete document (`<svg xmlns=… viewBox=… width=… height=…>…</svg>`). */
  readonly svg: string;
  /** Natural width and height — the viewBox's own, so `w / h` is the aspect ratio. */
  readonly w: number;
  readonly h: number;
  /** Every id in the document starts with `${prefix}-`. */
  readonly prefix: string;
};

/** x, y, width, height of a viewBox. */
export type ViewBox = readonly [x: number, y: number, w: number, h: number];

/** Wrap a drawing's body in a self-contained document. The body may hold its own `<defs>`; ids must start with `prefix-`. */
export function piece(prefix: string, vb: ViewBox, body: string): Piece {
  const [x, y, w, h] = vb;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;
  return { svg, w, h, prefix };
}

const urls = new Map<string, string>();

/**
 * The `data:` URL for an SVG string, made once and kept. `encodeURIComponent` (not base64) keeps it short and works the same in
 * the browser and in node. The CSP names no `img-src`, so a data URL is allowed (corner.md → Look).
 */
export function svgDataUrl(svg: string): string {
  let u = urls.get(svg);
  if (u === undefined) { u = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; urls.set(svg, u); }
  return u;
}

/** A vertical or horizontal linear gradient with the given stops — shorthand for the drawings that need one. */
export function linear(id: string, stops: readonly (readonly [offset: number, colour: string, opacity?: number])[], x2 = 0, y2 = 1): string {
  const s = stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? "" : ` stop-opacity="${a}"`}/>`).join("");
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${s}</linearGradient>`;
}
