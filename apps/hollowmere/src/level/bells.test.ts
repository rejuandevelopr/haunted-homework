import fc from 'fast-check';
import { Box3, Mesh, MeshToonMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../render/palette';
import {
  BELL_BODY_HEIGHT,
  BELL_DROP,
  BELL_MOUTH_RADIUS,
  BELL_PROFILE,
  bellGeometries,
  bellMouthY,
  buildBell,
  type BellPlacement,
} from './bells';
import { BELLTOWER_BELLS } from './belltower.layout';

describe('bells', () => {
  it('has a shell profile that starts and ends on the axis and flares to the mouth', () => {
    const first = BELL_PROFILE[0]!;
    const last = BELL_PROFILE[BELL_PROFILE.length - 1]!;
    expect(first[0]).toBe(0);
    expect(last[0]).toBe(0);
    expect(last[1]).toBeCloseTo(BELL_BODY_HEIGHT, 5);
    expect(Math.max(...BELL_PROFILE.map(([r]) => r))).toBeCloseTo(BELL_MOUTH_RADIUS, 5);
  });

  it('builds each Bell Tower bell as a beam and a pivot with one toon mesh per palette token', () => {
    for (const placement of BELLTOWER_BELLS) {
      const built = buildBell(placement);
      expect(built.root.position.x).toBe(placement.x);
      expect(built.root.position.y).toBe(placement.y);
      expect(built.root.position.z).toBe(placement.z);
      expect(built.root.children).toContain(built.beam);
      expect(built.root.children).toContain(built.pivot);
      expect(built.pivot.children).toHaveLength(3);
      for (const mesh of [built.beam, ...built.pivot.children] as Mesh[]) {
        expect(mesh).toBeInstanceOf(Mesh);
        expect(mesh.material).toBeInstanceOf(MeshToonMaterial);
        expect(mesh.castShadow).toBe(true);
      }
    }
  });

  it('uses only palette tokens: stone-blue body, pumpkin trim, ink-night iron', () => {
    const tokens = [...bellGeometries(1).keys()];
    expect(tokens.sort()).toEqual(['ink-night', 'pumpkin', 'stone-blue']);
    for (const token of tokens) expect(Object.keys(PALETTE)).toContain(token);
  });

  // Property: the bell hangs under its beam and its size follows the scale.
  it('hangs under the beam, with its lip at `bellMouthY` and its mouth as wide as the scale says', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.3, max: 1.5, noNaN: true }), (scale) => {
        const placement: BellPlacement = { id: 'left', x: 0, y: 0, z: 0, rotY: 0, scale, beamLength: 3 };
        const box = new Box3().setFromObject(buildBell(placement).pivot);
        expect(box.max.y).toBeLessThanOrEqual(1e-6);
        // The clapper hangs 0.08 m under the lip at scale 1.
        expect(box.min.y).toBeGreaterThanOrEqual(-BELL_DROP * scale - 0.1 * scale - 1e-6);
        expect(bellMouthY(placement)).toBeCloseTo(-BELL_DROP * scale, 6);
        expect(box.max.x - box.min.x).toBeGreaterThanOrEqual(2 * BELL_MOUTH_RADIUS * scale - 1e-6);
      }),
      { numRuns: 25 },
    );
  });
});
