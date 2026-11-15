import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { buildColliders } from './colliders';
import { DOORSTEP_STEPS, facadeDetails } from './facadeDetails';
import { parseLayout, type LayoutBounds } from './layout';

const bounds: LayoutBounds = { min: [-20, -1, -20], max: [20, 20, 20] };
// A leaning door module on the right side of a street, outer face toward -X (the street center).
const door = { kit: 'wall_timber_door', pos: [6, 0, 0], rotY: Math.PI, rotZ: -0.08, scale: 3 };

describe('facadeDetails', () => {
  it('gives a ground floor door a back plate, three planks and two doorsteps; upstairs no steps', () => {
    const ground = facadeDetails(parseLayout([door], bounds)).map((d) => d.kind);
    expect(ground.filter((k) => k === 'door-back')).toHaveLength(1);
    expect(ground.filter((k) => k === 'door-plank')).toHaveLength(3);
    expect(ground.filter((k) => k === 'doorstep')).toHaveLength(DOORSTEP_STEPS.length);
    const upstairs = facadeDetails(parseLayout([{ ...door, pos: [6, 3, 0] }], bounds)).map((d) => d.kind);
    expect(upstairs).not.toContain('doorstep');
  });

  it('stands doorsteps level on the ground in front of the street face', () => {
    const steps = facadeDetails(parseLayout([door], bounds)).filter((d) => d.kind === 'doorstep');
    // Street face at x = 6 - 1.5 = 4.5; steps reach toward the center, never tilted by the lean.
    for (const { matrix } of steps) {
      const bottom = new Vector3(0, -0.5, 0).applyMatrix4(matrix);
      const up = new Vector3(0, 1, 0).transformDirection(matrix);
      const outer = new Vector3(0.5, 0, 0).applyMatrix4(matrix);
      expect(bottom.y).toBeCloseTo(0);
      expect(up.y).toBeCloseTo(1);
      expect(outer.x).toBeLessThan(4.5);
      expect(outer.x).toBeGreaterThan(3.8);
    }
  });

  it('puts stone patches on ground floor rail walls and bars on shutter windows', () => {
    const kinds = facadeDetails(
      parseLayout(
        [
          { ...door, kit: 'wall_timber_rail' },
          { ...door, kit: 'wall_timber_rail', pos: [6, 3, 0] },
          { ...door, kit: 'wall_timber_shutters', pos: [6, 3, 3] },
        ],
        bounds,
      ),
    ).map((d) => d.kind);
    expect(kinds.filter((k) => k === 'wall-stone')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'window-bar')).toHaveLength(3);
  });

  it('makes doorsteps solid for the player', () => {
    const colliders = buildColliders(parseLayout([door], bounds));
    expect(colliders.boxCount).toBe(1 + DOORSTEP_STEPS.length);
  });
});
