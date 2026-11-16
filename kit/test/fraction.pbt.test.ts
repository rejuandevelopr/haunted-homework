import fc from 'fast-check';
import { describe, it } from 'vitest';
import { fractionEquals, normalise, parseFraction } from '../src/math/fraction';

const RUNS = { numRuns: 300 };

const ws = fc.constantFrom('', ' ', '  ', '\t');
const smallInt = fc.integer({ min: 0, max: 100000 });
const posInt = fc.integer({ min: 1, max: 100000 });
const sign = fc.constantFrom('', '-', '+');

/** Strings in every accepted notation, with random whitespace, plus some junk. */
const numberString = fc.oneof(
  fc.tuple(ws, sign, smallInt, ws).map(([a, s, n, b]) => `${a}${s}${n}${b}`),
  fc
    .tuple(ws, sign, smallInt, fc.integer({ min: 0, max: 999999 }), ws)
    .map(([a, s, i, f, b]) => `${a}${s}${i}.${f}${b}`),
  fc.tuple(ws, sign, smallInt, ws, posInt, ws).map(([a, s, n, w, d, b]) => `${a}${s}${n}${w}/${w}${d}${b}`),
  fc
    .tuple(ws, sign, smallInt, smallInt, posInt, ws)
    .map(([a, s, whole, n, d, b]) => `${a}${s}${whole} ${n}/${d}${b}`),
  fc.string({ maxLength: 20 }),
);

describe('fraction properties', () => {
  /**
   * Property: a/b == ka/kb for k in 2..20.
   * **Validates: Requirements 2, 3**
   */
  it('a/b equals ka/kb for every k in 2..20', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -100000, max: 100000 }),
        fc.integer({ min: 1, max: 100000 }),
        fc.integer({ min: 2, max: 20 }),
        (a, b, k) => {
          const base = `${a}/${b}`;
          const scaled = `${a * k}/${b * k}`;
          return (
            fractionEquals(base, scaled) &&
            parseFraction(base)?.num === parseFraction(scaled)?.num &&
            parseFraction(base)?.den === parseFraction(scaled)?.den
          );
        },
      ),
      RUNS,
    );
  });

  /**
   * Property: normalise is idempotent on fraction strings.
   * **Validates: Requirements 2, 3**
   */
  it('normalise is idempotent', () => {
    fc.assert(
      fc.property(numberString, (s) => {
        const once = normalise(s);
        if (once === null) return true;
        return normalise(once) === once;
      }),
      RUNS,
    );
  });

  /**
   * Parsing arbitrary text never throws and a valid result always has den >= 1.
   * **Validates: Requirements 2, 3**
   */
  it('parseFraction never throws on arbitrary strings', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'binary', maxLength: 60 }), numberString), (s) => {
        const f = parseFraction(s);
        return f === null || (Number.isSafeInteger(f.num) && Number.isSafeInteger(f.den) && f.den >= 1);
      }),
      RUNS,
    );
  });
});
