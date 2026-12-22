/**
 * Builds the Autumn tree's points off the page's thread (lib/idle-tree/build.ts takes about a second on a laptop and
 * longer on a till tablet; on the page that second would hold up the tap that wakes the screen). The arrays go back as
 * transfers, not copies.
 */
import { buildTree } from "./build";

const ctx = self as unknown as { onmessage: ((e: MessageEvent<{ q: number }>) => void) | null; postMessage: (m: unknown, t: Transferable[]) => void };
ctx.onmessage = (e) => {
  const d = buildTree(e.data.q);
  ctx.postMessage(d, [d.P.buffer, d.C.buffer, d.Ln.buffer, d.S.buffer, d.Fa.buffer, d.FL.buffer, d.FLo.buffer, d.Wp.buffer]);
};
