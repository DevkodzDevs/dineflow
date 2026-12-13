"use client";
import { useEffect } from "react";
import { frameBox, isTypingTarget, keyboardOpen, overlap, scrollDelta } from "@/lib/keyboardFit";

/** The nearest ancestor that actually scrolls vertically (the app's frame, a dialog's body, a list) — not the page. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return null;
}

/**
 * The iPad keyboard no longer hides what you type (2026-12-13). Mounted once in the shell (and Master control's).
 * On iPadOS the keyboard shrinks only `visualViewport`, never the layout viewport, and the frame is locked to the
 * layout viewport (lib/keyboardFit.ts, globals.css "the keyboard"). While a touch screen's keyboard is up this
 * writes `--vv-h` / `--vv-top` on <html> and sets `data-kb`; the CSS sizes the frame from them, so the frame is
 * exactly the visible part. When a field takes focus it is scrolled to the middle of the scroller it lives in
 * once the keyboard has settled. Closing the keyboard removes it all. A mouse-only machine never runs any of it.
 */
export function KeyboardFit() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !window.matchMedia("(any-pointer: coarse)").matches) return;
    const root = document.documentElement;
    let raf = 0, timer = 0, was = false;

    const reveal = () => {
      const f = document.activeElement as HTMLElement | null;
      if (!f || !isTypingTarget(f)) return;
      const sc = scroller(f); if (!sc) return;
      const seen = { top: vv.offsetTop, bottom: vv.offsetTop + vv.height };           // the visible part, in client coordinates
      const box = sc.getBoundingClientRect();
      const view = overlap({ top: box.top, bottom: box.bottom }, seen);
      const r = f.getBoundingClientRect();
      const d = scrollDelta({ top: r.top, bottom: r.bottom }, view);
      if (d) sc.scrollBy({ top: d, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    // the keyboard slides up over ~300ms and the viewport reports in steps — wait for it to land
    const later = (ms = 320) => { clearTimeout(timer); timer = window.setTimeout(reveal, ms); };

    const sync = () => {
      raf = 0;
      const open = keyboardOpen(window.innerHeight, vv.height, vv.scale);
      if (open) {
        const b = frameBox(vv.height, vv.offsetTop);
        root.style.setProperty("--vv-h", `${b.height}px`);
        root.style.setProperty("--vv-top", `${b.top}px`);
        root.setAttribute("data-kb", "");
        if (!was) later();                       // the keyboard has just come up under a field that was already focused
        else later(180);                         // it grew or moved (the suggestions strip, a different keyboard)
      } else if (was) {
        root.removeAttribute("data-kb");
        root.style.removeProperty("--vv-h"); root.style.removeProperty("--vv-top");
        clearTimeout(timer);
      }
      was = open;
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(sync); };
    const onFocus = (e: FocusEvent) => { if (isTypingTarget(e.target as HTMLElement)) later(); };

    vv.addEventListener("resize", queue);
    vv.addEventListener("scroll", queue);
    document.addEventListener("focusin", onFocus);
    queue();
    return () => {
      cancelAnimationFrame(raf); clearTimeout(timer);
      vv.removeEventListener("resize", queue); vv.removeEventListener("scroll", queue);
      document.removeEventListener("focusin", onFocus);
      root.removeAttribute("data-kb"); root.style.removeProperty("--vv-h"); root.style.removeProperty("--vv-top");
    };
  }, []);
  return null;
}
