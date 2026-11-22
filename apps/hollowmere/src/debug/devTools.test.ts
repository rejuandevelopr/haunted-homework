import { describe, expect, it } from 'vitest';
import { MAX_ANSWER_WISPS } from '../entities/Wisps';
import { LEVEL_ZONES, type ZoneId } from '../rules/zones';
import {
  devWispOptions,
  MAX_SCRIPT_WRONG,
  parseScreenParam,
  parseWrongParam,
  parseZoneParam,
  resolveStartZone,
} from './devTools';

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
  it('accepts title, play and results', () => {
    expect(parseScreenParam('title')).toBe('title');
    expect(parseScreenParam('play')).toBe('play');
    expect(parseScreenParam('results')).toBe('results');
  });

  it('ignores a missing or unknown value', () => {
    expect(parseScreenParam(null)).toBeNull();
    expect(parseScreenParam('')).toBeNull();
    expect(parseScreenParam('Results')).toBeNull();
    expect(parseScreenParam('Title')).toBeNull();
  });
});

describe('parseWrongParam', () => {
  it('reads a small whole number and clamps it', () => {
    expect(parseWrongParam('0')).toBe(0);
    expect(parseWrongParam('3')).toBe(3);
    expect(parseWrongParam('42')).toBe(MAX_SCRIPT_WRONG);
  });

  it('gives 0 for a missing or malformed value', () => {
    expect(parseWrongParam(null)).toBe(0);
    expect(parseWrongParam('')).toBe(0);
    expect(parseWrongParam('-1')).toBe(0);
    expect(parseWrongParam('x')).toBe(0);
  });
});

describe('parseZoneParam', () => {
  it('accepts the zone numbers 1 to 4', () => {
    for (const n of [1, 2, 3, 4]) expect(parseZoneParam(String(n))).toBe(n);
  });

  it('rejects anything else', () => {
    for (const bad of [null, '', '0', '5', '-1', '1.5', '01', '2 ', 'two', '1e0']) {
      expect(parseZoneParam(bad), String(bad)).toBeNull();
    }
  });
});

describe('resolveStartZone', () => {
  const both = (): boolean => true;
  const marketOnly = (zone: ZoneId): boolean => zone === 'marketStreet';

  it('gives no start without a requested zone', () => {
    expect(resolveStartZone(null, LEVEL_ZONES, both)).toBeNull();
  });

  it('maps the zone number to its index in the level when the zone has a world', () => {
    expect(resolveStartZone(1, LEVEL_ZONES, both)).toEqual({ index: 0, fellBack: false });
    expect(resolveStartZone(2, LEVEL_ZONES, both)).toEqual({ index: 1, fellBack: false });
    expect(resolveStartZone(2, LEVEL_ZONES, marketOnly)).toEqual({ index: 1, fellBack: false });
  });

  it('falls back to the first zone with a world when the zone has none', () => {
    expect(resolveStartZone(1, LEVEL_ZONES, marketOnly)).toEqual({ index: 1, fellBack: true });
  });

  it('falls back when the zone is not in the level yet', () => {
    const shortLevel = LEVEL_ZONES.slice(0, 2);
    expect(resolveStartZone(4, shortLevel, both)).toEqual({ index: 0, fellBack: true });
  });

  it('gives null, never a crash, when no level zone has a world', () => {
    expect(resolveStartZone(3, LEVEL_ZONES, () => false)).toBeNull();
  });
});
