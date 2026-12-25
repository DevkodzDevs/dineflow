/**
 * What the page and the robot's engine say to each other (lib/pet-robot/). The engine never reads or touches the page: the
 * page tells it what it needs to know and it answers with short lines. The same messages go to a worker (postMessage) or,
 * where a device cannot draw 3-D in a worker, to the engine on the page's own thread.
 */
import type { Outfit } from "@/lib/petRobot";
import type { Sky } from "@/lib/weather/sky";

/** The robot's scenes: the work screens (all the same, starting at a different spot), the idle screen, and the sign-in page. */
export type PetMode = "orders" | "dashboard" | "settings" | "kitchen" | "rooms" | "staff" | "idle" | "sign-in";
export type PetFile = { url: string; name: string; label: string };
export type Perch = { x: number; y: number; w: number; h: number; name: string; /** a number of its own, the same wherever the page is scrolled to: no two snow banks have one outline */ s?: number };
export type Look = { x: number; y: number } | "away" | null;
export type ReactKind = "add" | "send" | "paid" | "oops" | "look" | "login" | "wake" | "ready" | "checkin" | "clockin" | "task" | "saved";

/** What the engine is told when it starts. */
export type PetEnv = {
  mode: PetMode; want: Outfit; psize: "small" | "medium"; pace: "calm" | "normal" | "lively";
  pet: boolean; vis: boolean; W: number; H: number; dpr: number; pad: number; left: number; right: number; reduce: boolean; low: boolean;
  files: Partial<Record<Outfit, PetFile>>;
};

export type ToEngine =
  | { t: "init"; canvas: HTMLCanvasElement | OffscreenCanvas; s: PetEnv }
  | { t: "dom"; rects: Float32Array; perches: Perch[]; /** what the rain and snow land on, only while there is weather */ roofs?: Perch[] }
  /** the page scrolled: the roofs moved with it, until they are measured again */
  | { t: "slide"; dy: number }
  | { t: "look"; v: Look; lid: boolean }
  | { t: "view"; W: number; H: number; dpr: number; pad: number; left: number; right: number; force?: boolean }
  | { t: "vis"; v: boolean }
  | { t: "pet"; on: boolean }
  | { t: "mode"; k: PetMode }
  | { t: "wear"; o: Outfit; why?: string }
  | { t: "psize"; v: "small" | "medium" }
  | { t: "pace"; v: "calm" | "normal" | "lively" }
  | { t: "react"; kind: ReactKind; x: number; y: number; label?: string }
  | { t: "perform"; name: string }
  /** Madz: fly to (x, y) — its feet there — point at it, then answer "arrived" with the same id (lib/madz/press.ts) */
  | { t: "visit"; x: number; y: number; id: number; label: string }
  /** Madz is listening: stop right where it is, face the person and do nothing else, until told it may carry on */
  | { t: "listen"; on: boolean }
  | { t: "ptr"; k: "move" | "down" | "leave"; x?: number; y?: number; mouse?: boolean }
  /** the sky over the property, or "off"; `light`: the page is a light theme (weather.ts) */
  | { t: "weather"; k: Sky; light: boolean }
  | { t: "key" }
  | { t: "stats" }
  | { t: "yield"; ms: number }
  | { t: "kill" }
  | { t: "lose" };

export type PetStats = {
  st: string; x: number; y: number; h: number; wearing: string; kept: string; rescued: number; low: boolean; geo: number; tex: number;
  fps: number; work: number; busy: boolean; tier: number; cap: boolean; pr: number; calls: number; tris: number; said: string; worker: boolean; listening: boolean;
};

export type FromEngine =
  | { t: "alive" }
  | { t: "ready" }
  | { t: "beat" }
  /** the size (in page pixels) of the picture just drawn: the page shows it at exactly that size */
  | { t: "drawn"; W: number; H: number }
  | { t: "say"; s: string }
  | { t: "arrived"; id: number }
  | { t: "size"; s: string }
  | { t: "load"; s: string }
  | { t: "lost" }
  | { t: "nogl" }
  | { t: "fail"; s: string }
  | { t: "err"; s: string }
  | ({ t: "stats" } & (PetStats | { st: "loading" }));

/** One end of the line: the engine posts with `post` and is handed messages through `on`. */
export type EnginePort = { post: (m: FromEngine) => void; on: ((m: ToEngine) => void) | null };
