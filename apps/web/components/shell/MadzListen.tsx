import { Mic } from "lucide-react";

/**
 * How Madz shows that it is listening (2026-12-24, the owner on the pen-stroke doodle that was here for a day: "simple and
 * better"). Two things, both calm, instead of waves, bars and stars round the head:
 *
 *  - MadzRing: one round spotlight BEHIND the robot. It breathes while Madz waits for you; two soft ripples run out of it
 *    while you speak; it stands still while Madz thinks.
 *  - MadzPill: one small pill above it. Waiting: a microphone and "I'm listening…". While you speak the microphone turns into
 *    a little voice meter and the words appear beside it, in the same pill, so nothing jumps. Thinking: three dots.
 *
 * MadzMic is the sign that stays when nobody has spoken for a while and the robot is about its day: a small round microphone
 * at its shoulder, because the microphone is never on without a sign. Only transform and opacity move.
 */
export type EarMode = "listening" | "hearing" | "thinking" | "bye";

export function MadzRing({ mode, label }: { mode: EarMode; label: string }) {
  return (
    <span className="mz-ring" data-madz-doodle={mode} data-madz-mic={mode === "thinking" ? undefined : "on"} role="img" aria-label={label}>
      {mode === "hearing" && <><i className="mz-ripple" /><i className="mz-ripple" /></>}
      <i className="mz-disc" />
    </span>
  );
}

export function MadzPill({ mode, text }: { mode: EarMode; text: string }) {
  return (
    <span className="mz-pill" data-mode={mode} data-madz-status={mode}>
      <span className="mz-dot" aria-hidden>
        {mode === "hearing" ? <span className="mz-meter"><i /><i /><i /><i /><i /></span>
          : mode === "thinking" ? <span className="mz-think"><i /><i /><i /></span>
          : <Mic size={16} strokeWidth={2.4} />}
        {mode === "bye" && <b />}
      </span>
      <span className="mz-words" data-madz-heard={mode === "hearing" ? "" : undefined}>{text}</span>
    </span>
  );
}

export function MadzMic({ label }: { label: string }) {
  return <span className="mz-micon" data-madz-mic="on" role="img" aria-label={label}><Mic size={15} strokeWidth={2.5} aria-hidden /></span>;
}
