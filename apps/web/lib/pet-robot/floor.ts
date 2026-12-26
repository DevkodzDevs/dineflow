/**
 * Where the robot's floor is on a work screen (2026-12-25, the owner: "the Send to kitchen bar covers the robot — it must stand on
 * top of it and do its things there"). The floor is the foot of the screen, or the top of a phone's tab bar, or the top of a bar
 * that stands above that: a page marks such a bar `data-robot-floor`. On a bar it stays between the bar's ends, and
 * nowhere does it stand behind the round buttons in the corner (Assist, Ready).
 */
export type Box = { left: number; right: number; top: number; bottom: number };
/** pad: how far the floor is above the foot of the screen · left / right: how much of each side it keeps out of · bar: it is on such a bar */
export type Floor = { pad: number; left: number; right: number; bar: boolean };

export function floorOf(W: number, H: number, tab: Box | null, bars: Box[], orbs: Box[]): Floor {
  const seen = (b: Box | null): b is Box => !!b && b.bottom > b.top && b.right > b.left && b.top < H && b.bottom > 0;
  const f: Floor = { pad: seen(tab) ? Math.max(0, H - tab.top + 6) : 0, left: 0, right: 0, bar: false };
  for (const b of bars) {
    /* wide enough to live on, and at the foot of the screen: a bar in the middle of a page is only part of the page */
    if (!seen(b) || b.right - b.left < W * 0.55 || H - b.bottom > f.pad + 60 || H - b.top > H * 0.4 || H - b.top <= f.pad) continue;
    f.pad = H - b.top; f.left = Math.max(0, b.left); f.right = Math.max(0, W - b.right); f.bar = true;   // standing 2 to 3 px clear; lower, a nap sitting down hides its shoes behind the bar
  }
  for (const o of orbs) if (seen(o) && o.left > W / 2 && o.bottom > H - f.pad - H * 0.12) f.right = Math.max(f.right, W - o.left + 4);
  return f;
}
