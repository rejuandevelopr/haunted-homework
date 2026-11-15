import { describe, expect, it } from 'vitest';
import { inkEdgeStrength, type InkTap, type InkTaps, type Vec3 } from './inkEdge';
import { DEFAULT_POST_SETTINGS, outlineThicknessPx, type OutlineSettings } from './postSettings';

/**
 * Ray cast a 1080p view (70 degree vertical fov, camera at the origin looking down -z)
 * and run the CPU copy of the outline math on the five taps the shader would read.
 */
const HEIGHT = 1080;
const PX = Math.tan((35 * Math.PI) / 180) / (HEIGHT / 2);
const FAR = 200;
const RADIUS = outlineThicknessPx(HEIGHT) / 2;
const settings = DEFAULT_POST_SETTINGS.outline;
const OLD_SETTINGS: OutlineSettings = { ...settings, depthThreshold: 0.05, normalThreshold: 0.4 };

type Scene = (x: number, y: number) => InkTap;

const BACKGROUND: InkTap = { z: FAR, n: [0, 0, 1] };

/** Vertical cylinder (axis along y) at view space (cx, cz), cz negative. */
function cylinder(cx: number, cz: number, r: number): Scene {
  return (x) => {
    const dx = x * PX;
    // |t * (dx, -1) - (cx, cz)|^2 = r^2, nearest root.
    const a = dx * dx + 1;
    const b = -2 * (dx * cx - cz);
    const c = cx * cx + cz * cz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return BACKGROUND;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    const n: Vec3 = [(t * dx - cx) / r, 0, (-t - cz) / r];
    return { z: t, n };
  };
}

/** Nearest hit across several shapes. */
function union(...scenes: Scene[]): Scene {
  return (x, y) => scenes.map((s) => s(x, y)).reduce((best, hit) => (hit.z < best.z ? hit : best), BACKGROUND);
}

function taps(scene: Scene, x: number, y: number): InkTaps {
  return {
    c: scene(x, y),
    l: scene(x - RADIUS, y),
    r: scene(x + RADIUS, y),
    d: scene(x, y - RADIUS),
    u: scene(x, y + RADIUS),
  };
}

function edgeAt(scene: Scene, x: number, y = 0, s: OutlineSettings = settings): number {
  return inkEdgeStrength(taps(scene, x, y), s);
}

/** Taps for two flat surfaces side by side: center and left on `a`, right on `b`. */
function step(a: InkTap, b: InkTap): InkTaps {
  return { c: a, l: a, r: b, d: a, u: a };
}

function facing(z: number, n: Vec3 = [0, 0, 1]): InkTap {
  return { z, n };
}

function bend(degrees: number): Vec3 {
  const rad = (degrees * Math.PI) / 180;
  return [Math.sin(rad), 0, Math.cos(rad)];
}

describe('ink edge thresholds', () => {
  it('draws no lines on a flat street, even at grazing angles', () => {
    // Ground 1.6 m below a level camera, rows from 5 m out to 30 m out.
    const ground: Scene = (_x, y) => ({ z: 1.6 / (-y * PX), n: [0, 1, 0] });
    for (let y = -300; y <= -45; y += 1) {
      expect(edgeAt(ground, 0, y)).toBeLessThan(0.01);
    }
  });

  it('draws no lines inside a curved surface', () => {
    const tube = cylinder(0, -5, 0.25);
    for (let x = -60; x <= 60; x += 1) {
      const inside = tube(x - 3, 0) !== BACKGROUND && tube(x + 3, 0) !== BACKGROUND;
      if (inside) expect(edgeAt(tube, x)).toBeLessThan(0.01);
    }
  });

  it('draws a 3 px silhouette line at 1080p', () => {
    const tube = cylinder(0, -5, 0.25);
    let inked = 0;
    for (let x = 0; x <= 60; x += 1) if (edgeAt(tube, x) >= 0.5) inked += 1;
    expect(inked).toBe(3);
  });

  it('inks a tube crossing in front of itself', () => {
    // Like the torus knot: a front tube partly covering a tube 0.5 m behind it.
    const knot = union(cylinder(0, -10, 0.25), cylinder(0.3, -10.75, 0.25));
    const silhouette = Math.atan(0.25 / 10) / PX;
    expect(edgeAt(knot, Math.round(silhouette))).toBeGreaterThan(0.99);
  });

  it('inks a flat board 0.5 m in front of a wall at 10 m from depth alone', () => {
    // Same normals on both sides, so only the depth term can find this edge.
    const overlap = step(facing(10), facing(10.5));
    expect(inkEdgeStrength(overlap, settings)).toBeGreaterThan(0.99);
    expect(inkEdgeStrength(overlap, OLD_SETTINGS)).toBe(0);
  });

  it('inks a 90 degree box corner and a 45 degree bevel', () => {
    expect(inkEdgeStrength(step(facing(5, bend(-45)), facing(5, bend(45))), settings)).toBeGreaterThan(0.99);
    expect(inkEdgeStrength(step(facing(5), facing(5, bend(45))), settings)).toBeGreaterThan(0.95);
    expect(inkEdgeStrength(step(facing(5), facing(5, bend(45))), OLD_SETTINGS)).toBe(0);
  });

  it('leaves gentle 20 degree facets clean', () => {
    expect(inkEdgeStrength(step(facing(5), facing(5, bend(20))), settings)).toBe(0);
  });

  it('drops far cobblestone detail but keeps far silhouettes, so distant stones do not flicker', () => {
    const z = settings.detailFadeEnd + 2;
    // A stone's side crease and its small relief step far away: no line.
    expect(inkEdgeStrength(step(facing(z, bend(-45)), facing(z, bend(45))), settings)).toBe(0);
    expect(inkEdgeStrength(step(facing(z), facing(z + 0.6)), settings)).toBe(0);
    // A house front 5 m in front of the next one at the same distance keeps its line (fog fades it later).
    expect(inkEdgeStrength(step(facing(z), facing(z + 5)), settings)).toBeGreaterThan(0.5);
    // Close up the same crease is a full line.
    expect(inkEdgeStrength(step(facing(5, bend(-45)), facing(5, bend(45))), settings)).toBeGreaterThan(0.99);
  });

  it('fades cobble lines on the ground earlier than wall creases, so mid distance stones do not scribble', () => {
    const z = settings.groundFadeEnd + 1;
    const up: Vec3 = [0, 1, 0];
    const stoneTop = (d: number): InkTap => ({ z: d, n: up });
    const stoneSide = (d: number): InkTap => ({ z: d, n: [0, 0, 1] });
    // A cobble's top meeting its side: no line past the ground fade.
    expect(inkEdgeStrength(step(stoneTop(z), stoneSide(z)), settings, up)).toBe(0);
    // A joint channel: the next row's stone 0.37 m behind the tops beside it.
    expect(inkEdgeStrength(step(stoneTop(z), stoneTop(z + 0.37)), settings, up)).toBe(0);
    // The same crease on a wall (no tap facing up) keeps its line at that distance.
    expect(inkEdgeStrength(step(facing(z, bend(-45)), facing(z, bend(45))), settings, up)).toBeGreaterThan(0.99);
    // A curb step (about 10 %) and a pumpkin against the street keep their lines.
    expect(inkEdgeStrength(step(stoneTop(z), stoneTop(z * 1.11)), settings, up)).toBeGreaterThan(0.5);
    expect(inkEdgeStrength(step(facing(z), stoneTop(z * 1.4)), settings, up)).toBeGreaterThan(0.99);
    // Close up every stone keeps its full outline.
    expect(inkEdgeStrength(step(stoneTop(2), stoneSide(2)), settings, up)).toBeGreaterThan(0.99);
  });

  it('fades lines out with distance', () => {
    const far = step(facing(settings.fadeEnd + 1, bend(-45)), facing(settings.fadeEnd + 1, bend(45)));
    expect(inkEdgeStrength(far, settings)).toBe(0);
  });
});
