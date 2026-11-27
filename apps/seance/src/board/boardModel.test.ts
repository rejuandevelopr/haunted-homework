import { MAX_OPTIONS, MIN_OPTIONS } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CENTER,
  WALL_AREA,
  WALL_COLS,
  WALL_JITTER_X,
  WALL_JITTER_Y,
  WALL_ROWS,
  beamTarget,
  clampOptionCount,
  isBoardKey,
  moveSelection,
  optionPositions,
  planchetteTarget,
  seedFrom,
  wallPositions,
  type BoardKey,
} from './boardModel';

const KEYS: readonly BoardKey[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

describe('optionPositions', () => {
  it('gives one position per option for 3, 4 and 5 options', () => {
    for (let n = MIN_OPTIONS; n <= MAX_OPTIONS; n += 1) {
      expect(optionPositions(n)).toHaveLength(n);
    }
  });

  it('keeps every position inside the board and no two options on the same spot', () => {
    for (let n = MIN_OPTIONS; n <= MAX_OPTIONS; n += 1) {
      const points = optionPositions(n);
      for (const p of points) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(100);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(100);
      }
      expect(new Set(points.map((p) => `${p.x},${p.y}`)).size).toBe(n);
    }
  });

  it('puts the first option at the top left', () => {
    const first = optionPositions(4)[0];
    expect(first?.x).toBeLessThan(CENTER.x);
    expect(first?.y).toBeLessThan(CENTER.y);
  });

  it('brings a count outside 3 to 5 into range', () => {
    expect(clampOptionCount(0)).toBe(MIN_OPTIONS);
    expect(clampOptionCount(-4)).toBe(MIN_OPTIONS);
    expect(clampOptionCount(99)).toBe(MAX_OPTIONS);
    expect(clampOptionCount(4.9)).toBe(4);
    expect(clampOptionCount(Number.NaN)).toBe(MIN_OPTIONS);
    expect(optionPositions(99)).toHaveLength(MAX_OPTIONS);
  });
});

describe('moveSelection', () => {
  it('moves to the next option with Right and Down, and to the previous with Left and Up', () => {
    expect(moveSelection(1, 4, 'ArrowRight')).toBe(2);
    expect(moveSelection(1, 4, 'ArrowDown')).toBe(2);
    expect(moveSelection(1, 4, 'ArrowLeft')).toBe(0);
    expect(moveSelection(1, 4, 'ArrowUp')).toBe(0);
  });

  it('wraps around at both ends', () => {
    expect(moveSelection(3, 4, 'ArrowRight')).toBe(0);
    expect(moveSelection(0, 4, 'ArrowLeft')).toBe(3);
    expect(moveSelection(4, 5, 'ArrowDown')).toBe(0);
  });

  it('brings a start index that is out of range back into range', () => {
    expect(moveSelection(-1, 3, 'ArrowRight')).toBe(0);
    expect(moveSelection(7, 3, 'ArrowLeft')).toBe(0);
    expect(moveSelection(Number.NaN, 3, 'ArrowRight')).toBe(1);
  });
});

describe('planchetteTarget', () => {
  it('returns the position of the selected option', () => {
    const positions = optionPositions(4);
    expect(planchetteTarget(positions, 2)).toBe(positions[2]);
  });

  it('rests at the centre when there are no positions', () => {
    expect(planchetteTarget([], 0)).toBe(CENTER);
  });
});

describe('isBoardKey', () => {
  it('accepts the four arrows only', () => {
    for (const key of KEYS) expect(isBoardKey(key)).toBe(true);
    expect(isBoardKey('Enter')).toBe(false);
    expect(isBoardKey('a')).toBe(false);
  });
});

describe('wallPositions', () => {
  it('is the same for the same seed and different for another seed (somewhere)', () => {
    expect(wallPositions(4, 11)).toEqual(wallPositions(4, 11));
    const layouts = new Set(Array.from({ length: 20 }, (_, seed) => JSON.stringify(wallPositions(4, seed))));
    expect(layouts.size).toBeGreaterThan(5);
  });

  it('gives 3 to 5 answers in reading order, each in its own cell', () => {
    for (let n = MIN_OPTIONS; n <= MAX_OPTIONS; n += 1) {
      const points = wallPositions(n, 3);
      expect(points).toHaveLength(n);
      const keys = points.map((p) => Math.floor((p.y - WALL_AREA.y0) / ((WALL_AREA.y1 - WALL_AREA.y0) / WALL_ROWS)) * WALL_COLS + Math.floor((p.x - WALL_AREA.x0) / ((WALL_AREA.x1 - WALL_AREA.x0) / WALL_COLS)));
      expect(new Set(keys).size).toBe(n);
      expect([...keys].sort((a, b) => a - b)).toEqual(keys);
    }
  });

  it('seeds a number from text the same way every time', () => {
    expect(seedFrom('ss-01')).toBe(seedFrom('ss-01'));
    expect(seedFrom('ss-01')).not.toBe(seedFrom('ss-02'));
  });
});

// Feature: seance-tutor, Property 2: wall answers are inside the screen and never overlap
describe('property: the wall layout', () => {
  it('keeps every answer inside the wall area and every pair apart, for any count and seed', () => {
    const cellW = (WALL_AREA.x1 - WALL_AREA.x0) / WALL_COLS;
    const cellH = (WALL_AREA.y1 - WALL_AREA.y0) / WALL_ROWS;
    fc.assert(
      fc.property(fc.integer({ min: -2, max: 9 }), fc.integer({ min: 0, max: 2_000_000_000 }), (count, seed) => {
        const points = wallPositions(count, seed);
        for (const p of points) {
          expect(p.x).toBeGreaterThanOrEqual(WALL_AREA.x0);
          expect(p.x).toBeLessThanOrEqual(WALL_AREA.x1);
          expect(p.y).toBeGreaterThanOrEqual(WALL_AREA.y0);
          expect(p.y).toBeLessThanOrEqual(WALL_AREA.y1);
        }
        for (let i = 0; i < points.length; i += 1) {
          for (let j = i + 1; j < points.length; j += 1) {
            const a = points[i];
            const b = points[j];
            if (!a || !b) continue;
            const apartSideways = Math.abs(a.x - b.x) >= cellW - 2 * WALL_JITTER_X - 0.01;
            const apartUpDown = Math.abs(a.y - b.y) >= cellH - 2 * WALL_JITTER_Y - 0.01;
            expect(apartSideways || apartUpDown).toBe(true);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('the beam lands on a real answer for any wall layout and any keys', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 2_000_000_000 }),
        fc.array(fc.constantFrom(...KEYS), { maxLength: 40 }),
        (count, seed, keys) => {
          const positions = wallPositions(count, seed);
          let selected = 0;
          for (const key of keys) {
            selected = moveSelection(selected, count, key);
            expect(positions).toContain(beamTarget(positions, selected));
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// Feature: seance-tutor, Property 1: the planchette always lands on a real option
describe('property: the planchette always lands on a real option', () => {
  it('holds for any option count, start index and sequence of keys', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: -5, max: 12 }), fc.double({ noDefaultInfinity: false })),
        fc.integer({ min: -100, max: 100 }),
        fc.array(fc.constantFrom(...KEYS), { maxLength: 60 }),
        (count, start, keys) => {
          const positions = optionPositions(count);
          let selected = start;
          for (const key of keys) {
            selected = moveSelection(selected, count, key);
            expect(Number.isInteger(selected)).toBe(true);
            expect(selected).toBeGreaterThanOrEqual(0);
            expect(selected).toBeLessThan(positions.length);
            expect(positions).toContain(planchetteTarget(positions, selected));
          }
          // Also for a start index that was never moved (no keys pressed).
          expect(positions).toContain(planchetteTarget(positions, start));
        },
      ),
      { numRuns: 200 },
    );
  });
});
