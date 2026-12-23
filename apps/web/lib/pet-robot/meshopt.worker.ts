/**
 * Unpacks the pet robot's outfit files (meshopt) when the robot runs on the page's own thread (lib/pet-robot/engine.ts).
 * The decoder is WebAssembly, which the app's pages may not compile (CSP script-src has no 'wasm-unsafe-eval', and it is
 * not added for this); a worker is a file of its own and is not under the page's script rule. It also keeps the unpacking off
 * the app's thread. Each request is one buffer in, one buffer out (transferred, not copied).
 */
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

type Ask = { id: number; count: number; stride: number; source: Uint8Array; mode: string; filter?: string };
const ctx = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage: (m: unknown, t?: Transferable[]) => void };
ctx.onmessage = (e) => {
  const { id, count, stride, source, mode, filter } = e.data;
  MeshoptDecoder.ready.then(() => {
    const out = new Uint8Array(count * stride);
    MeshoptDecoder.decodeGltfBuffer(out, count, stride, source, mode, filter);
    ctx.postMessage({ id, out }, [out.buffer]);
  }).catch((err: unknown) => ctx.postMessage({ id, error: String(err) }));
};
