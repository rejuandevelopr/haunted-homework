import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Box3, Vector3 } from 'three';
import { DOORSTEP_JACK, JACK_ALONG, JACK_STEP_OVERLAP, doorstepDressing } from './doorstepDressing';
import { facadeDetails } from './facadeDetails';
import { KIT_BOUNDS } from './kitBounds';
import { entryMatrix, parseLayout, type LayoutBounds, type PlacedEntry } from './layout';
import { STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from './street.layout';

const bounds: LayoutBounds = { min: [-20, -1, -20], max: [20, 20, 20] };
// A leaning ground floor door on the right side of a street, outer face toward -X (the street center).
const door = { kit: 'wall_timber_door', pos: [6, 0, 0], rotY: Math.PI, rotZ: -0.08, scale: 3 };

const stepBoxes = (entries: readonly PlacedEntry[]): Box3[] =>
  facadeDetails(entries)
    .filter((d) => d.kind === 'doorstep')
    .map((d) => new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5)).applyMatrix4(d.matrix));

/** True if a pumpkin (a round footprint) stays off every doorstep. The jack o' lantern's bulge may overhang the low step's side. */
function clearOfSteps(piece: PlacedEntry, steps: readonly Box3[]): boolean {
  const { min, max } = KIT_BOUNDS[piece.kit];
  // Plus a millimeter: the street layout rounds positions to millimeters.
  const overhang = piece.kit === 'pumpkin_jack' ? JACK_STEP_OVERLAP + 1e-3 : 0;
  const radius = (Math.max(max[0] - min[0], max[2] - min[2]) / 2) * piece.scale - overhang;
  const center = new Vector3((min[0] + max[0]) / 2, 0, (min[2] + max[2]) / 2).applyMatrix4(entryMatrix(piece));
  return steps.every((step) => {
    const dx = Math.max(step.min.x - center.x, 0, center.x - step.max.x);
    const dz = Math.max(step.min.z - center.z, 0, center.z - step.max.z);
    return Math.hypot(dx, dz) >= radius;
  });
}

/** Base of a door's street face. */
const doorFace = (d: PlacedEntry): Vector3 => new Vector3(0.5, 0, 0).applyMatrix4(entryMatrix(d));

describe('doorstepDressing', () => {
  it('stands a jack o lantern beside the steps of a ground floor door, a plain pumpkin on the other side', () => {
    const dressing = doorstepDressing(parseLayout([door], bounds));
    const jack = dressing.find((e) => e.kit === 'pumpkin_jack')!;
    const pumpkin = dressing.find((e) => e.kit === 'pumpkin')!;
    expect(jack).toBeDefined();
    expect(pumpkin).toBeDefined();
    // On the sidewalk in front of the street face (x 4.5), on opposite sides of the door (z 0).
    expect(jack.pos[0]).toBeCloseTo(4.5 - DOORSTEP_JACK.out, 1);
    expect(Math.abs(jack.pos[2])).toBeCloseTo(JACK_ALONG, 1);
    expect(Math.sign(pumpkin.pos[2])).toBe(-Math.sign(jack.pos[2]));
    expect(doorstepDressing(parseLayout([{ ...door, pos: [6, 3, 0] }], bounds))).toHaveLength(0);
  });

  it('turns the carved face (model +Z) toward the street, and toward the given point', () => {
    const placed = parseLayout([door], bounds);
    const straight = doorstepDressing(placed).find((e) => e.kit === 'pumpkin_jack')!;
    expect(Math.sin(straight.rotY)).toBeLessThan(-0.9);
    const turned = doorstepDressing(placed, { faceToward: [0, 20] }).find((e) => e.kit === 'pumpkin_jack')!;
    expect(Math.cos(turned.rotY)).toBeGreaterThan(0.4);
    expect(Math.sin(turned.rotY)).toBeLessThan(0);
  });

  it('moves the jack o lantern to the other side when a lamp post stands in its place', () => {
    const placed = parseLayout([door], bounds);
    const jackZ = doorstepDressing(placed).find((e) => e.kit === 'pumpkin_jack')!.pos[2];
    const post = { kit: 'lamp_post', pos: [3.9, 0, jackZ], rotY: -Math.PI / 2 };
    const moved = doorstepDressing(parseLayout([door, post], bounds)).find((e) => e.kit === 'pumpkin_jack')!;
    expect(Math.sign(moved.pos[2])).toBe(-Math.sign(jackZ));
  });

  it('never puts a pumpkin on the doorsteps, for any door position and turn', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -10, max: 10, noNaN: true }),
        fc.double({ min: -10, max: 10, noNaN: true }),
        fc.constantFrom(0, Math.PI / 2, Math.PI, -Math.PI / 2),
        (x, z, rotY) => {
          const placed = parseLayout([{ ...door, pos: [x, 0, z], rotY }], bounds);
          const steps = stepBoxes(placed);
          const dressing = doorstepDressing(placed, { faceToward: [0, 18] });
          expect(dressing.some((e) => e.kit === 'pumpkin_jack')).toBe(true);
          for (const piece of dressing) expect(clearOfSteps(piece, steps), piece.kit).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('gives every street door of Hollowmere Lane a jack o lantern beside its steps', () => {
    const entries = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
    const doors = entries.filter((e) => e.kit === 'wall_timber_door' && e.pos[1] < 0.5);
    const jacks = entries.filter((e) => e.kit === 'pumpkin_jack');
    const steps = stepBoxes(entries);
    expect(doors.length).toBeGreaterThan(8);
    for (const d of doors) {
      const face = doorFace(d);
      const near = jacks.filter((j) => Math.hypot(j.pos[0] - face.x, j.pos[2] - face.z) < JACK_ALONG + 0.6);
      expect(near.length, `door at ${d.pos.join(', ')}`).toBeGreaterThanOrEqual(1);
    }
    for (const piece of entries.filter((e) => e.kit === 'pumpkin_jack' || e.kit === 'pumpkin' || e.kit === 'pumpkin_small')) {
      expect(clearOfSteps(piece, steps), `${piece.kit} at ${piece.pos.join(', ')}`).toBe(true);
    }
  });
});
