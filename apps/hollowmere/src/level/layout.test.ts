import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Vector3 } from 'three';
import { KIT_BOUNDS } from './kitBounds';
import { getKitEntry, isKitKey, listKitKeys } from './kitRegistry';
import {
  LayoutError,
  MAX_SCALE,
  MAX_TILT,
  MIN_SCALE,
  entryFootprint,
  entryMatrix,
  groupByKit,
  insideBounds,
  parseLayout,
  type LayoutBounds,
  type LayoutEntry,
} from './layout';

const bounds: LayoutBounds = { min: [-14, -1, -40], max: [14, 16, 32] };

const staticKits = listKitKeys().filter((key) => ['building', 'ground', 'prop', 'light'].includes(getKitEntry(key).category));
const characterKits = listKitKeys().filter((key) => !staticKits.includes(key));

const inRange = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const validEntry: fc.Arbitrary<LayoutEntry> = fc.record(
  {
    kit: fc.constantFrom(...staticKits),
    pos: fc.tuple(inRange(bounds.min[0], bounds.max[0]), inRange(bounds.min[1], bounds.max[1]), inRange(bounds.min[2], bounds.max[2])),
    rotY: inRange(-10, 10),
    rotZ: inRange(-MAX_TILT, MAX_TILT),
    scale: inRange(MIN_SCALE, MAX_SCALE),
  },
  { requiredKeys: ['kit', 'pos', 'rotY'] },
);

/** Any string that is not a registry key. */
const unknownKit = fc.string().filter((key) => !isKitKey(key));

describe('parseLayout', () => {
  it('places every valid entry inside the bounds, with defaults filled in', () => {
    fc.assert(
      fc.property(fc.array(validEntry, { maxLength: 20 }), (layout) => {
        const placed = parseLayout(layout, bounds);
        expect(placed).toHaveLength(layout.length);
        placed.forEach((entry, i) => {
          const source = layout[i]!;
          expect(entry.kit).toBe(source.kit);
          expect(entry.pos).toEqual(source.pos);
          expect(insideBounds(entry.pos, bounds)).toBe(true);
          expect(entry.rotZ).toBe(source.rotZ ?? 0);
          expect(entry.scale).toBe(source.scale ?? 1);
        });
      }),
    );
  });

  it('rejects unknown kit keys, wherever they sit in the layout', () => {
    fc.assert(
      fc.property(fc.array(validEntry, { maxLength: 8 }), unknownKit, fc.nat(), (layout, kit, at) => {
        const bad = [...layout];
        bad.splice(at % (layout.length + 1), 0, { kit, pos: [0, 0, 0], rotY: 0 });
        expect(() => parseLayout(bad, bounds)).toThrow(LayoutError);
        expect(() => parseLayout(bad, bounds)).toThrow(/unknown kit key/);
      }),
    );
  });

  it('rejects positions outside the bounds on any axis', () => {
    fc.assert(
      fc.property(validEntry, fc.integer({ min: 0, max: 2 }), fc.boolean(), inRange(0.001, 100), (entry, axis, above, by) => {
        const pos = [...entry.pos] as [number, number, number];
        pos[axis] = above ? bounds.max[axis]! + by : bounds.min[axis]! - by;
        expect(() => parseLayout([{ ...entry, pos }], bounds)).toThrow(/outside the layout bounds/);
      }),
    );
  });

  it('rejects characters and animation clips in a static layout', () => {
    for (const kit of characterKits) {
      expect(() => parseLayout([{ kit, pos: [0, 0, 0], rotY: 0 }], bounds)).toThrow(/cannot be placed/);
    }
  });

  it('rejects broken numbers and shapes, and lists every issue', () => {
    const layout = [
      { kit: 'pumpkin', pos: [0, Number.NaN, 0], rotY: 0 },
      { kit: 'pumpkin', pos: [0, 0], rotY: 0 },
      { kit: 'pumpkin', pos: [0, 0, 0], rotY: Infinity },
      { kit: 'pumpkin', pos: [0, 0, 0], rotY: 0, scale: 0 },
      { kit: 'pumpkin', pos: [0, 0, 0], rotY: 0, rotZ: 1 },
      'pumpkin',
      null,
    ];
    try {
      parseLayout(layout, bounds);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(LayoutError);
      expect((err as LayoutError).issues).toHaveLength(layout.length);
    }
    expect(() => parseLayout({ kit: 'pumpkin' }, bounds)).toThrow(/must be an array/);
  });

  it('does not keep references to the input arrays', () => {
    const pos: [number, number, number] = [1, 0, 1];
    const [placed] = parseLayout([{ kit: 'pumpkin', pos, rotY: 0 }], bounds);
    pos[0] = 99;
    expect(placed!.pos[0]).toBe(1);
  });
});

describe('entryMatrix and entryFootprint', () => {
  it('moves the model origin to pos', () => {
    fc.assert(
      fc.property(validEntry, (raw) => {
        const [entry] = parseLayout([raw], bounds);
        const origin = new Vector3().applyMatrix4(entryMatrix(entry!));
        expect(origin.distanceTo(new Vector3(...entry!.pos))).toBeLessThan(1e-6);
      }),
    );
  });

  it('turns the model +X toward -Z for a quarter turn, as three.js does', () => {
    const [entry] = parseLayout([{ kit: 'wall_wood', pos: [0, 0, 0], rotY: Math.PI / 2 }], bounds);
    const x = new Vector3(1, 0, 0).applyMatrix4(entryMatrix(entry!));
    expect(x.z).toBeCloseTo(-1);
  });

  it('tilts the model top toward -X for a positive rotZ', () => {
    const [entry] = parseLayout([{ kit: 'wall_wood', pos: [0, 0, 0], rotY: 0, rotZ: 0.1 }], bounds);
    const up = new Vector3(0, 1, 0).applyMatrix4(entryMatrix(entry!));
    expect(up.x).toBeCloseTo(-Math.sin(0.1));
  });

  it('gives a footprint that holds any point of the model bounds, turned and scaled', () => {
    fc.assert(
      fc.property(validEntry, inRange(0, 1), inRange(0, 1), inRange(0, 1), (raw, u, v, w) => {
        const [entry] = parseLayout([raw], bounds);
        const fp = entryFootprint(entry!);
        const { min, max } = KIT_BOUNDS[entry!.kit];
        const point = new Vector3(
          min[0] + (max[0] - min[0]) * u,
          min[1] + (max[1] - min[1]) * v,
          min[2] + (max[2] - min[2]) * w,
        ).applyMatrix4(entryMatrix(entry!));
        const eps = 1e-6;
        expect(point.x).toBeGreaterThanOrEqual(fp.minX - eps);
        expect(point.x).toBeLessThanOrEqual(fp.maxX + eps);
        expect(point.z).toBeGreaterThanOrEqual(fp.minZ - eps);
        expect(point.z).toBeLessThanOrEqual(fp.maxZ + eps);
      }),
    );
  });
});

describe('groupByKit', () => {
  it('keeps every entry once, in layout order inside each kit', () => {
    fc.assert(
      fc.property(fc.array(validEntry, { maxLength: 30 }), (layout) => {
        const placed = parseLayout(layout, bounds);
        const groups = groupByKit(placed);
        const total = [...groups.values()].reduce((sum, group) => sum + group.length, 0);
        expect(total).toBe(placed.length);
        for (const [kit, group] of groups) {
          expect(group).toEqual(placed.filter((entry) => entry.kit === kit));
        }
      }),
    );
  });
});
