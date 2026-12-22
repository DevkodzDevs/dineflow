/**
 * Puts the Autumn tree on a canvas (lib/idle-tree/, 2026-12-23). The idle screen imports this file only when the tree is
 * the chosen picture and the screen actually comes on, so the app carries none of it otherwise. The points are built in
 * a worker; until they arrive the screen stays dark. `failed` is called when this device cannot show the tree (no
 * worker, no WebGL fit to use, or the build took too long) — the idle screen then shows a painting. `stop()` ends it all
 * at any moment: the worker if it is still building, the drawing and its GPU memory if it is showing.
 */
import type { TreeData } from "./build";
import { startTreeScene } from "./scene";

/** A smaller budget on a phone-sized screen, few cores or little memory. */
export function treeBudget(): number {
  const nav = navigator as Navigator & { deviceMemory?: number };
  if ((nav.deviceMemory ?? 8) <= 2) return 0.3;
  const small = Math.min(screen.width, screen.height) < 700 || (nav.hardwareConcurrency || 4) <= 4;
  return small ? 0.36 : 0.5;
}

export function runTree(canvas: HTMLCanvasElement, opts: { still?: boolean; failed: () => void }): () => void {
  let worker: Worker | null = null, stopScene: (() => void) | null = null, ended = false, slow = 0;
  const end = () => { ended = true; window.clearTimeout(slow); worker?.terminate(); worker = null; stopScene?.(); stopScene = null; };
  const fail = () => { if (ended) return; end(); opts.failed(); };
  try { worker = new Worker(new URL("./worker.ts", import.meta.url)); } catch { queueMicrotask(fail); return end; }
  slow = window.setTimeout(fail, 20_000);
  worker.onerror = fail;
  worker.onmessage = (e: MessageEvent<TreeData>) => {
    if (ended) return;
    window.clearTimeout(slow); worker?.terminate(); worker = null;
    const scene = startTreeScene(canvas, e.data, { still: opts.still });
    if (!scene) { fail(); return; }
    stopScene = scene.stop;
  };
  worker.postMessage({ q: treeBudget() });
  return end;
}
