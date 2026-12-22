import { describe, expect, it } from "vitest";
import { buildTree } from "./build";
import { treeShot } from "./scene";

describe("the Autumn tree's points (lib/idle-tree/build.ts)", () => {
  const d = buildTree(0.05);   // a tiny budget: the same scene, a twentieth of the points
  it("gives whole, finite points with a colour each, and nothing past the arrays", () => {
    expect(d.n).toBeGreaterThan(20_000);
    expect(d.P.length).toBe(d.n * 3);
    expect(d.C.length).toBe(d.n * 4);
    let bad = 0;
    for (let i = 0; i < d.P.length; i++) if (!Number.isFinite(d.P[i]) || Math.abs(d.P[i]) > 60) bad++;
    expect(bad).toBe(0);
  });
  it("has red-tree leaves that sway, twigs that sway less, and still ground", () => {
    let leaf = 0, twig = 0, still = 0;
    for (let i = 0; i < d.n; i++) { const a = d.C[i * 4 + 3]; if (a >= 128) leaf++; else if (a > 0) twig++; else still++; }
    expect(leaf).toBeGreaterThan(0);
    expect(twig).toBeGreaterThan(0);
    expect(still).toBeGreaterThan(leaf);
  });
  it("is the same scene every time (seeded), with falling leaves, scan lines and a breeze", () => {
    const e = buildTree(0.05);
    expect(e.n).toBe(d.n);
    expect(e.P[1234]).toBe(d.P[1234]);
    expect(d.nFa).toBe(90);
    expect(d.nLn).toBeGreaterThan(0);
    expect(d.FLo.length).toBe(180);
    expect(d.Wp.length).toBe(170 * 4);
  });
});

describe("the Autumn tree's camera", () => {
  it("keeps the camera off the ground and out of the trunk, and fades only at the cuts", () => {
    for (const wide of [true, false]) for (let t = 0; t < 21; t += 0.25) {
      const s = treeShot(t, wide), r = Math.hypot(s.eye[0], s.eye[2]);
      expect(s.eye[1], `${t} ${wide}`).toBeGreaterThan(1.5);
      expect(r + s.eye[1], `${t} ${wide}`).toBeGreaterThan(3);
      expect(s.fade).toBeGreaterThanOrEqual(0.08);
      expect(s.fade).toBeLessThanOrEqual(1);
    }
    expect(treeShot(8, true).fade).toBe(1);
  });
  it("on a wide screen, orbits the whole tree in the close shot (never closer than 16)", () => {
    for (let t = 4.6; t < 13; t += 0.2) { const s = treeShot(t, true); expect(Math.hypot(s.eye[0], s.eye[2])).toBeGreaterThan(16); }
  });
});
