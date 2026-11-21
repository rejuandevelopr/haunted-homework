import { describe, expect, it } from 'vitest';
import { BOB_AMPLITUDE, createWispPath, setupWispPath, type WispArea } from './wispPath';
import {
  MIN_DRIFT,
  ROW_GAP,
  SLOT_GAP,
  createWispSlot,
  mixSeed,
  planWispSlots,
  wispRow,
  type WispFigure,
  type WispSlot,
} from './wispLayout';

const FIGURE: WispFigure = { headTop: 0.34, signTopBelow: 0.19, bodyHalfWidth: 0.32 };
const STREET: WispArea = { x: 0, z: 11, halfWidth: 3.9, halfDepth: 0.5, y: 1.4 };
const EPS = 1e-9;

function slots(n = 5): WispSlot[] {
  return Array.from({ length: n }, createWispSlot);
}

/** Front view box of one wisp over its whole drift: the sign or body width plus the path's x drift. */
interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

function driftBoxes(area: WispArea, widths: readonly number[], heights: readonly number[], seed = 7): Box[] {
  const out = slots(widths.length);
  planWispSlots(area, FIGURE, widths, heights, widths.length, out);
  const path = createWispPath();
  return widths.map((w, i) => {
    const slot = out[i]!;
    setupWispPath(path, slot, mixSeed(seed, i), 0, 1, 1.2);
    const half = Math.max(w, 2 * FIGURE.bodyHalfWidth) / 2 + path.ampX;
    return {
      minX: path.centerX - half,
      maxX: path.centerX + half,
      minY: path.centerY - path.ampY - FIGURE.signTopBelow - heights[i]!,
      maxY: path.centerY + path.ampY + FIGURE.headTop,
    };
  });
}

function overlaps(a: Box, b: Box): boolean {
  return a.minX < b.maxX - EPS && b.minX < a.maxX - EPS && a.minY < b.maxY - EPS && b.minY < a.maxY - EPS;
}

function expectNoOverlap(boxes: readonly Box[]): void {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(overlaps(boxes[i]!, boxes[j]!), `wisps ${i} and ${j}`).toBe(false);
    }
  }
}

describe('planWispSlots', () => {
  it('puts short signs in one row across the area, each drifting only inside its own slot', () => {
    const widths = [0.95, 0.95, 0.95, 0.95];
    const heights = [0.43, 0.43, 0.43, 0.43];
    const out = slots(4);
    expect(planWispSlots(STREET, FIGURE, widths, heights, 4, out)).toBe(1);
    for (const slot of out) {
      expect(slot.y).toBe(STREET.y);
      expect(slot.z).toBe(STREET.z);
      expect(slot.halfDepth).toBe(STREET.halfDepth);
      expect(slot.halfWidth).toBeGreaterThanOrEqual(MIN_DRIFT);
    }
    // Left to right in option order, and the row stays inside the area.
    for (let i = 1; i < 4; i++) expect(out[i]!.x).toBeGreaterThan(out[i - 1]!.x);
    expect(out[0]!.x - out[0]!.halfWidth - widths[0]! / 2).toBeGreaterThanOrEqual(STREET.x - STREET.halfWidth - EPS);
    expect(out[3]!.x + out[3]!.halfWidth + widths[3]! / 2).toBeLessThanOrEqual(STREET.x + STREET.halfWidth + EPS);
    expectNoOverlap(driftBoxes(STREET, widths, heights));
  });

  it('uses two rows when five wide signs do not fit side by side: 0, 2, 4 low and 1, 3 above, no overlap', () => {
    // The widest sign is 2.32 m (512 px at the smallest font), two lines tall.
    const widths = [2.32, 2.32, 2.32, 2.32, 2.32];
    const heights = [0.81, 0.81, 0.81, 0.81, 0.81];
    const out = slots(5);
    expect(planWispSlots(STREET, FIGURE, widths, heights, 5, out)).toBe(2);
    expect(out.map((_, i) => wispRow(i, 2))).toEqual([0, 1, 0, 1, 0]);
    expect([out[0]!.y, out[2]!.y, out[4]!.y]).toEqual([STREET.y, STREET.y, STREET.y]);
    expect(out[1]!.y).toBe(out[3]!.y);
    // The upper row's lowest sign edge clears the low row's highest head by ROW_GAP, bob included.
    const lowTop = STREET.y + FIGURE.headTop + BOB_AMPLITUDE;
    const upperBottom = out[1]!.y - FIGURE.signTopBelow - heights[1]! - BOB_AMPLITUDE;
    expect(upperBottom - lowTop).toBeCloseTo(ROW_GAP, 9);
    expectNoOverlap(driftBoxes(STREET, widths, heights));
  });

  it('never lets signs overlap for any mix of 1 to 5 sign widths from 0.5 to 2.32 m', () => {
    const sizes = [0.5, 0.95, 1.4, 1.9, 2.32];
    for (let n = 1; n <= 5; n++) {
      for (let k = 0; k < sizes.length; k++) {
        const widths = Array.from({ length: n }, (_, i) => sizes[(i + k) % sizes.length]!);
        const heights = widths.map((w) => (w > 2 ? 0.81 : 0.43));
        expectNoOverlap(driftBoxes(STREET, widths, heights, n * 10 + k));
      }
    }
  });

  it('keeps slot neighbours SLOT_GAP apart and never narrower than the body', () => {
    const widths = [0.3, 0.3, 0.3];
    const out = slots(3);
    planWispSlots(STREET, FIGURE, widths, [0.4, 0.4, 0.4], 3, out);
    const lane = (i: number): [number, number] => {
      const half = FIGURE.bodyHalfWidth + out[i]!.halfWidth;
      return [out[i]!.x - half, out[i]!.x + half];
    };
    expect(lane(1)[0] - lane(0)[1]).toBeCloseTo(SLOT_GAP, 9);
    expect(lane(2)[0] - lane(1)[1]).toBeCloseTo(SLOT_GAP, 9);
  });

  it('centers a row that is wider than the area and gives it no sideways drift', () => {
    const narrow: WispArea = { ...STREET, halfWidth: 1 };
    const out = slots(2);
    expect(planWispSlots(narrow, FIGURE, [2.32, 2.32], [0.43, 0.43], 2, out)).toBe(2);
    expect(out[0]!.x).toBeCloseTo(narrow.x, 9);
    expect(out[0]!.halfWidth).toBe(0);
  });

  it('writes nothing for no wisps and clamps the count to the slots given', () => {
    expect(planWispSlots(STREET, FIGURE, [], [], 0, slots(5))).toBe(0);
    const out = slots(2);
    expect(planWispSlots(STREET, FIGURE, [1, 1, 1], [0.4, 0.4, 0.4], 3, out)).toBe(1);
  });
});

describe('mixSeed', () => {
  it('is stable for the same inputs and differs between counters', () => {
    expect(mixSeed(42, 3)).toBe(mixSeed(42, 3));
    const seen = new Set<number>();
    for (let i = 0; i < 16; i++) seen.add(mixSeed(42, i));
    expect(seen.size).toBe(16);
    expect(Number.isInteger(mixSeed(Number.NaN, 0))).toBe(true);
    expect(mixSeed(0xffffffff, 1)).toBeGreaterThanOrEqual(0);
  });
});
