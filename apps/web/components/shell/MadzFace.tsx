/**
 * Madz's little face: two eyes that blink, look up while it listens, look about while it thinks, smile when done. Used in the
 * robot's bubble (MadzBubble.tsx) and, beside the Assist mark, in the Assist panel (Assist.tsx) — its own file so Assist never
 * loads the bubble. Colours come from --madz-a / --madz-c (set by .madz-bubble or .madz-vars).
 */
export function MadzFace({ mood, className }: { mood: string; className?: string }) {
  return (
    <span className={"madz-face" + (className ? ` ${className}` : "")} data-mood={mood} aria-hidden>
      <span className="madz-eye" /><span className="madz-eye" />
    </span>
  );
}
