/**
 * perfGuard (look, T2): the one-way quality dial for a round on a slow phone. Pure — no DOM, no clock: the game feeds it the
 * length of each frame in milliseconds and reads the level back.
 *
 * Every `window` frames (120) it looks at how many were slower than `slowMs` (24 ms, i.e. under about 42 fps). If more than a
 * quarter were, quality steps down one level. It judges at most `windows` times (2: the first ~240 frames), so a round can drop to
 * level 2 but the guard never flips back up and never keeps second-guessing — a round has one quality ladder, one way, per round.
 * A frame longer than `gapMs` (250) is a hidden tab or a paused round, not a slow phone: it is not counted.
 *
 * Levels (`qualityFor`): 0 everything; 1 no particles, no crowd loop, canvas pixel ratio at most 1.5; 2 also pixel ratio 1 and no shake.
 */

export type Quality = {
  level: 0 | 1 | 2;
  /** Confetti, sparks and trails that are only decoration. */
  particles: boolean;
  /** The looping crowd (Super Over's stands). */
  crowdLoop: boolean;
  /** Screen shake on a wicket or a big shot. */
  shake: boolean;
  /** The highest canvas pixel ratio to ask `fitCanvas` for. */
  maxDpr: number;
};

export function qualityFor(level: 0 | 1 | 2): Quality {
  if (level === 0) return { level, particles: true, crowdLoop: true, shake: true, maxDpr: 2 };
  if (level === 1) return { level, particles: false, crowdLoop: false, shake: true, maxDpr: 1.5 };
  return { level, particles: false, crowdLoop: false, shake: false, maxDpr: 1 };
}

export type PerfGuardOptions = {
  /** Frames per judging window. Default 120. */
  window?: number;
  /** A frame slower than this (ms) is "slow". Default 24. */
  slowMs?: number;
  /** More than this share of slow frames in a window steps quality down. Default 0.25. */
  share?: number;
  /** How many windows are judged in all. Default 2. */
  windows?: number;
  /** A frame longer than this (ms) is a gap (hidden tab), not counted. Default 250. */
  gapMs?: number;
};

export type PerfGuard = {
  /** Feed one frame's length (ms); returns the level now in force. */
  frame(ms: number): 0 | 1 | 2;
  /** The level now in force. */
  level(): 0 | 1 | 2;
};

export function perfGuard(opts: PerfGuardOptions = {}): PerfGuard {
  const window = opts.window ?? 120, slowMs = opts.slowMs ?? 24, share = opts.share ?? 0.25, windows = opts.windows ?? 2, gapMs = opts.gapMs ?? 250;
  let level: 0 | 1 | 2 = 0, seen = 0, slow = 0, judged = 0;
  return {
    frame(ms: number) {
      if (judged >= windows || level === 2) return level;
      if (!(ms >= 0) || ms > gapMs) return level;
      seen++;
      if (ms > slowMs) slow++;
      if (seen >= window) {
        if (slow / seen > share) level = (level + 1) as 0 | 1 | 2;
        judged++; seen = 0; slow = 0;
      }
      return level;
    },
    level: () => level,
  };
}
