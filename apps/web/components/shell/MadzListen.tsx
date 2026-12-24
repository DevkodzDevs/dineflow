/**
 * How Madz shows that it is listening (2026-12-24, the owner on the circle and the pill that were here for a day: "even simpler
 * and smaller — just one wave or a vibration"). One sign and nothing else: five small rounded bars over its head, about as
 * wide as a finger, with no box, circle or words. The same five bars say everything:
 *
 *  - listening: a slow ripple runs through them;
 *  - hearing: they vibrate while you speak;
 *  - thinking: one hop runs along them;
 *  - bye: they sink into five dots and fade;
 *  - roaming (quiet for a while, the robot about its day) and under a finished answer: the slow ripple, a little smaller —
 *    the microphone is never on without a sign.
 *
 * Only transform and opacity move. A screen reader gets the words (`label`).
 */
export type WaveMode = "listening" | "hearing" | "thinking" | "bye" | "roaming";

export function MadzWave({ mode, label }: { mode: WaveMode; label: string }) {
  return (
    <span className="mz-wave" data-madz-doodle={mode} data-madz-mic={mode === "thinking" || mode === "bye" ? undefined : "on"} role="img" aria-label={label}>
      <i /><i /><i /><i /><i />
    </span>
  );
}
