import { describe, expect, it } from 'vitest';
import { wrongAnswerWax } from './candle';
import { ZONES } from './zones';

describe('wrongAnswerWax', () => {
  it('takes nothing in Zone 1 and 5 wax in Zones 2 to 4', () => {
    expect(wrongAnswerWax(ZONES[0], false)).toBe(0);
    expect(wrongAnswerWax(ZONES[1], false)).toBe(5);
    expect(wrongAnswerWax(ZONES[2], false)).toBe(5);
    expect(wrongAnswerWax(ZONES[3], false)).toBe(5);
  });

  it('takes nothing in relaxed mode', () => {
    for (const zone of ZONES) expect(wrongAnswerWax(zone, true)).toBe(0);
  });
});
