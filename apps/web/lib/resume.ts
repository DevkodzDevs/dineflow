/**
 * The app coming back to the front (2026-12-25, the owner's iPad: "I minimise the app, open it again and it lags for a while
 * before it is normal"). Everything that catches up used to start in the same instant — the screen's whole re-render, the open
 * calls, the food at the pass, the chat count, the version check, the robot's 3-D — while iOS was still putting the page back.
 * Now they take turns: the screen paints and takes taps first, then what the person is looking at, then the rest.
 *
 * `onReturn(fn, turn)` runs `fn(away)` in that turn each time the page is visible again (`away` = how long it was hidden, ms).
 * Hidden again before its turn: not run. Returns the way to take it off.
 */
export const TURN = { screen: 250, calls: 900, robot: 500, dock: 1500, chat: 2200, update: 4000 } as const;
type Job = { fn: (away: number) => void; at: number };

const jobs = new Set<Job>();
let hiddenAt = 0, timers: ReturnType<typeof setTimeout>[] = [], armed = false;

function arm() {
  if (armed || typeof document === "undefined") return; armed = true;
  document.addEventListener("visibilitychange", () => {
    timers.forEach(clearTimeout); timers = [];
    if (document.visibilityState !== "visible") { hiddenAt = Date.now(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    for (const j of jobs) timers.push(setTimeout(() => { if (jobs.has(j) && document.visibilityState === "visible") j.fn(away); }, j.at));
  });
}

export function onReturn(fn: (away: number) => void, turn: keyof typeof TURN): () => void {
  arm(); const j: Job = { fn, at: TURN[turn] }; jobs.add(j);
  return () => { jobs.delete(j); };
}
