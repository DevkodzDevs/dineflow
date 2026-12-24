/**
 * The listening doodle around the robot's head (2026-12-24, the owner: "when we talk to it, a doodle-design animation at its
 * head shows it is listening"). Pen strokes, drawn twice with a slightly different hand and swapped eight times a second,
 * the way a cartoon line "boils". Sound waves run in towards both ears, five bars dance over the head, little stars pop.
 *
 *  - listening: small and calm: Madz is waiting for you to speak
 *  - hearing: bigger, brighter, quicker: it hears you
 *  - roaming: only a small microphone beside the head: nobody has spoken for a while, the robot is about its day, and the
 *    microphone is still on (so it is never on without a sign)
 *
 * Only transform and opacity move (the compositor does it). Colours are --madz-a / -b / -c, as everywhere in Madz.
 */
export type DoodleMode = "listening" | "hearing" | "roaming";

const EAR_A = ["M52 84 C 42 96, 42 112, 53 124", "M37 72 C 20 92, 21 118, 39 137", "M23 60 C -1 88, 1 124, 25 150"];
const EAR_B = ["M53 85 C 44 95, 41 113, 51 123", "M39 71 C 22 94, 19 116, 37 138", "M21 62 C 2 86, -2 126, 27 148"];
/** five bars standing on top of the hat (their own little drawing, so they clear any hat) */
const BARS = [[12, 22, 37], [26, 11, 38], [40, 3, 39], [54, 12, 38], [68, 21, 37]];
const star = (x: number, y: number, r: number) => `M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28} Z`;

/** one pen stroke on a slightly wider stroke of the paper colour, so it reads on a dark sidebar and on a white card alike */
function Stroke({ d, className, delay }: { d: string; className: string; delay: number }) {
  return <g className={className} style={{ animationDelay: `${delay}s` }}><path className="mz-halo" d={d} /><path d={d} /></g>;
}

function Ear({ side, d }: { side: "l" | "r"; d: string[] }) {
  const paths = d.map((p, i) => <Stroke key={i} className="mz-wave" delay={(2 - i) * 0.16} d={p} />);
  return <g className="mz-ear" data-side={side} transform={side === "r" ? "translate(200 0) scale(-1 1)" : undefined}>{paths}</g>;
}

export function MadzDoodle({ mode, label }: { mode: DoodleMode; label: string }) {
  if (mode === "roaming") return (
    <span className="mz-micon" data-madz-mic="on" role="img" aria-label={label}>
      <svg viewBox="0 0 40 40" aria-hidden><g className="mz-pen">
        <path d="M20 6 C 24.5 6, 26 9, 26 12 L 25.6 19 C 25.4 23, 23 24.6, 20 24.6 C 17 24.6, 14.8 23, 14.6 19 L 14 12 C 14 8.6, 15.8 6, 20 6 Z" className="mz-fill" />
        <path d="M9.6 18 C 10 26, 14 30, 20 30 C 26 30, 30 26, 30.6 18" /><path d="M20 30 L 20.3 35.4" /><path d="M14.6 35.6 C 18 35, 22 35.2, 25.8 35.4" />
      </g></svg>
    </span>
  );
  return (
    <span className="mz-ears" data-madz-mic="on" data-mode={mode} data-madz-doodle={mode} role="img" aria-label={label}>
      {[EAR_A, EAR_B].map((d, k) => (
        <svg key={k} viewBox="0 0 200 200" className="mz-boil" data-hand={k} aria-hidden>
          <g className="mz-pen"><Ear side="l" d={d} /><Ear side="r" d={d} /></g>
          <g className="mz-stars"><path style={{ animationDelay: "0s" }} d={star(46 + k, 36, 8)} /><path style={{ animationDelay: ".45s" }} d={star(158 - k, 42, 6.5)} /><path style={{ animationDelay: ".8s" }} d={star(168, 20 + k, 4.5)} /></g>
        </svg>
      ))}
      <svg viewBox="0 0 80 42" className="mz-top" aria-hidden><g className="mz-pen">
        {BARS.map(([x, a, b], i) => <Stroke key={x} className="mz-bar" delay={i * 0.11} d={`M${x + 0.8} ${a} L ${x - 0.6} ${b}`} />)}
      </g></svg>
    </span>
  );
}
