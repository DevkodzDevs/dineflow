import type { CSSProperties } from "react";
import { svgDataUrl, type Piece } from "@/lib/corner/art/svg";

/**
 * One piece of the corner's art on the page (look, T2): an `<img>` of the piece's SVG as a data URL.
 *
 * Why an image and not inline SVG: each image has its own id space (two pieces' gradients never collide), the page gets one node per
 * piece instead of hundreds, the whole-app translator has nothing to walk, and a character is one compositor layer — so moving it is a
 * transform on a box. The CSP names no `img-src`, so `data:` is allowed.
 *
 * Give `h` or `w` (px, or any CSS length) and the other side follows the piece's own proportions; give both to fix the box; give neither
 * for the natural size. Decorative: no alt, hidden from assistive tech, not draggable. It imports only `art/svg`, so it is safe in
 * the page chunk — the pieces themselves are passed in by the game that has already loaded them.
 */
export function Art({ piece, h, w, className, style }: {
  piece: Piece;
  h?: number | string;
  w?: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  const aspect = piece.w / piece.h;
  const num = (v: number | string | undefined) => (typeof v === "number" ? v : undefined);
  const width = w ?? (h !== undefined ? (num(h) !== undefined ? Math.round(num(h)! * aspect * 100) / 100 : `calc(${h} * ${aspect})`) : piece.w);
  const height = h ?? (w !== undefined ? (num(w) !== undefined ? Math.round((num(w)! / aspect) * 100) / 100 : `calc(${w} / ${aspect})`) : piece.h);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a data: URL of our own art; next/image has nothing to optimise
    <img
      src={svgDataUrl(piece.svg)}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      className={className}
      style={{ display: "block", flex: "none", width, height, maxWidth: "none", userSelect: "none", ...style }}
    />
  );
}
