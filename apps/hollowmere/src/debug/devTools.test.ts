import { describe, expect, it } from 'vitest';
import { MAX_ANSWER_WISPS } from '../entities/Wisps';
import { devWispOptions, parseScreenParam } from './devTools';

describe('devWispOptions', () => {
  it('gives n distinct options', () => {
    expect(devWispOptions(1)).toEqual(['1/2']);
    const five = devWispOptions(5);
    expect(five).toHaveLength(5);
    expect(new Set(five).size).toBe(5);
  });

  it('clamps to 0 and MAX_ANSWER_WISPS', () => {
    expect(devWispOptions(0)).toEqual([]);
    expect(devWispOptions(-3)).toEqual([]);
    expect(devWispOptions(Number.NaN)).toEqual([]);
    expect(devWispOptions(99)).toHaveLength(MAX_ANSWER_WISPS);
    expect(devWispOptions(2.7)).toHaveLength(2);
  });
});

describe('parseScreenParam', () => {
  it('accepts title and play', () => {
    expect(parseScreenParam('title')).toBe('title');
    expect(parseScreenParam('play')).toBe('play');
  });

  it('ignores a missing or unknown value', () => {
    expect(parseScreenParam(null)).toBeNull();
    expect(parseScreenParam('')).toBeNull();
    expect(parseScreenParam('results')).toBeNull();
    expect(parseScreenParam('Title')).toBeNull();
  });
});
