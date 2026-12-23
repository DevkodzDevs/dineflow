/**
 * The pet robot's own thread (lib/pet-robot/engine.ts runs here when the device can draw 3-D in a worker): the page hands
 * over its canvas and from then on the robot's frames never touch the app's thread.
 */
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { boot } from "./engine";
import type { EnginePort, FromEngine, ToEngine } from "./types";

const ctx = self as unknown as { onmessage: ((e: MessageEvent<ToEngine>) => void) | null; postMessage: (m: FromEngine) => void };
const port: EnginePort = { post: (m) => ctx.postMessage(m), on: null };
ctx.onmessage = (e) => port.on?.(e.data);
boot(port, MeshoptDecoder);   // unpacked right here: a worker is not under the page's CSP
ctx.postMessage({ t: "alive" });
