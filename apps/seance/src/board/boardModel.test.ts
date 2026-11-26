import { MAX_OPTIONS, MIN_OPTIONS } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CENTER,
  clampOptionCount,
  isBoardKey,
  moveSelection,
  optionPositions,
  planchetteTarget,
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
