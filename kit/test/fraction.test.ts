import { describe, expect, it } from 'vitest';
import {
  fractionEquals,
  fractionToNumber,
  fractionToString,
  makeFraction,
  normalise,
  parseFraction,
} from '../src/math/fraction';

describe('parseFraction', () => {
  it('parses integers', () => {
    expect(parseFraction('7')).toEqual({ num: 7, den: 1 });
    expect(parseFraction('-12')).toEqual({ num: -12, den: 1 });
    expect(parseFraction('+3')).toEqual({ num: 3, den: 1 });
    expect(parseFraction('0')).toEqual({ num: 0, den: 1 });
  });

  it('parses decimals', () => {
    expect(parseFraction('0.75')).toEqual({ num: 3, den: 4 });
    expect(parseFraction('.5')).toEqual({ num: 1, den: 2 });
    expect(parseFraction('-2.25')).toEqual({ num: -9, den: 4 });
    expect(parseFraction('1.0')).toEqual({ num: 1, den: 1 });
  });

  it('parses and reduces fractions', () => {
    expect(parseFraction('3/4')).toEqual({ num: 3, den: 4 });
    expect(parseFraction('6/8')).toEqual({ num: 3, den: 4 });
    expect(parseFraction('-6 / 8')).toEqual({ num: -3, den: 4 });
    expect(parseFraction('8/4')).toEqual({ num: 2, den: 1 });
    expect(parseFraction('0/5')).toEqual({ num: 0, den: 1 });
  });

  it('parses mixed numbers', () => {
    expect(parseFraction('1 1/2')).toEqual({ num: 3, den: 2 });
    expect(parseFraction('  2   3 / 4 ')).toEqual({ num: 11, den: 4 });
    expect(parseFraction('-1 1/2')).toEqual({ num: -3, den: 2 });
  });

  it('returns null for invalid input without throwing', () => {
    const bad = ['', '   ', '-', 'abc', '1/0', '0/0', '1/', '/2', '1/2/3', '1..2', '1e3', '3/-4', '--1', '1,5', '½'];
    for (const s of bad) expect(parseFraction(s), JSON.stringify(s)).toBeNull();
    expect(parseFraction(undefined as unknown as string)).toBeNull();
    expect(parseFraction(42 as unknown as string)).toBeNull();
  });

  it('returns null for values too large to represent exactly', () => {
    expect(parseFraction('9'.repeat(40))).toBeNull();
    expect(parseFraction('0.' + '1'.repeat(40))).toBeNull();
    expect(parseFraction('999999999999999/1')).not.toBeNull();
    expect(parseFraction('999999999999999 1/999999999999999')).toBeNull();
  });
});

describe('makeFraction and formatting', () => {
  it('reduces and moves the sign to the numerator', () => {
    expect(makeFraction(2, -4)).toEqual({ num: -1, den: 2 });
    expect(makeFraction(0, -4)).toEqual({ num: 0, den: 1 });
  });

  it('rejects zero denominators and unsafe numbers', () => {
    expect(makeFraction(1, 0)).toBeNull();
    expect(makeFraction(1.5, 2)).toBeNull();
    expect(makeFraction(Number.MAX_SAFE_INTEGER + 1, 1)).toBeNull();
    expect(makeFraction(Number.NaN, 1)).toBeNull();
  });

  it('formats and converts', () => {
    expect(fractionToString({ num: 3, den: 4 })).toBe('3/4');
    expect(fractionToString({ num: -2, den: 1 })).toBe('-2');
    expect(fractionToNumber({ num: 1, den: 4 })).toBe(0.25);
  });
});

describe('normalise', () => {
  it('maps equivalent notations to one canonical string', () => {
    for (const s of ['1/2', '2/4', '0.5', '.5', ' 0 2/4 ', '50/100']) {
      expect(normalise(s), s).toBe('1/2');
    }
    expect(normalise('4/2')).toBe('2');
    expect(normalise('-0')).toBe('0');
    expect(normalise('nope')).toBeNull();
  });
});

describe('fractionEquals', () => {
  it('treats equivalent forms as equal', () => {
    expect(fractionEquals('1/2', '2/4')).toBe(true);
    expect(fractionEquals('0.5', '1/2')).toBe(true);
    expect(fractionEquals('1 1/2', '3/2')).toBe(true);
    expect(fractionEquals('1.5', '1 1/2')).toBe(true);
    expect(fractionEquals('2', '4/2')).toBe(true);
  });

  it('treats different values as unequal', () => {
    expect(fractionEquals('1/2', '1/3')).toBe(false);
    expect(fractionEquals('-1/2', '1/2')).toBe(false);
  });

  it('is false when either side is invalid', () => {
    expect(fractionEquals('1/0', '1/0')).toBe(false);
    expect(fractionEquals('abc', 'abc')).toBe(false);
    expect(fractionEquals('1/2', 'abc')).toBe(false);
  });

  it('accepts parsed fractions, including unreduced ones', () => {
    expect(fractionEquals({ num: 2, den: 4 }, '1/2')).toBe(true);
    expect(fractionEquals({ num: 1, den: 0 }, '1/2')).toBe(false);
  });
});
