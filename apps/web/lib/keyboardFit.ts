/**
 * The on-screen keyboard, decided in one place (components/shell/KeyboardFit.tsx runs it).
 *
 * On iPadOS (WebKit, so Chrome on an iPad too) the keyboard does not shrink the layout viewport — only the *visual*
 * viewport (`window.visualViewport`). The app's frame on a touch screen from 768px is locked to the layout viewport
 * (`html, body { height: 100%; overflow: hidden }`, `.deck { height: 100dvh }`, globals.css), so WebKit shifted the
 * layout under the keyboard to show the focused field, and the frame — a whole screen tall — slid up out of the
 * visible part: the top bar, then an empty black band, then the keyboard (the owner's iPad, 2026-12-13).
 * These are the pure parts: is the keyboard up, where the frame must sit, how far to scroll a field into view.
 */

/** How much shorter than the layout viewport the visible part must be before we call it "a keyboard".
 *  A collapsing address bar is ≤ ~80px; the shortcuts strip of a hardware keyboard ~55px; a software keyboard 250px+. */
export const KEYBOARD_MIN_PX = 120;

/** Space kept between a field and the edge of what is visible after it has been brought into view. */
export const FIELD_PAD_PX = 16;

/** Is a software keyboard (or anything that big) covering the layout viewport? A pinch zoom shrinks `visualViewport.height`
 *  too, so a zoomed page is never "keyboard". */
export function keyboardOpen(innerHeight: number, vvHeight: number, vvScale = 1): boolean {
  if (!(innerHeight > 0) || !(vvHeight > 0)) return false;
  if (vvScale > 1.02) return false;
  return innerHeight - vvHeight >= KEYBOARD_MIN_PX;
}

/** Where the app frame must sit while the keyboard is up: from the visual viewport's top, as tall as it is. */
export function frameBox(vvHeight: number, vvOffsetTop: number): { top: number; height: number } {
  return { top: Math.max(0, Math.round(vvOffsetTop)), height: Math.max(0, Math.round(vvHeight)) };
}

export interface Span { top: number; bottom: number }

/**
 * How far to scroll a container so a field is visible. `field` and `view` are in the same coordinates (client).
 * 0 when the field is already inside `view` with `pad` to spare; otherwise the field is centred in `view`
 * (a field taller than the view is lined up with its top instead, so the caret's line stays reachable).
 */
export function scrollDelta(field: Span, view: Span, pad = FIELD_PAD_PX): number {
  const room = view.bottom - view.top;
  if (!(room > 0)) return 0;
  if (field.top >= view.top + pad && field.bottom <= view.bottom - pad) return 0;
  const h = field.bottom - field.top;
  if (h > room - pad * 2) return Math.round(field.top - view.top - pad);
  return Math.round((field.top + field.bottom) / 2 - (view.top + view.bottom) / 2);
}

/** The part of `a` that is inside `b` (a collapsed span if they do not meet) — a scroller clipped to the visible screen. */
export function overlap(a: Span, b: Span): Span {
  const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
  return bottom > top ? { top, bottom } : { top, bottom: top };
}

const NO_TYPING = new Set(["button", "submit", "reset", "checkbox", "radio", "range", "file", "color", "image", "hidden"]);

/** Does focusing this raise a keyboard? Text-like inputs, textareas, selects and contenteditable — not buttons, ticks or sliders. */
export function isTypingTarget(t: { tagName?: string; type?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!t) return false;
  const tag = (t.tagName ?? "").toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") return !NO_TYPING.has((t.type ?? "text").toLowerCase());
  return !!t.isContentEditable;
}
