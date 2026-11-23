import { describe, expect, it } from 'vitest';
import { MAX_ANSWER_WISPS } from '../entities/Wisps';
import { LEVEL_ZONES, type ZoneId } from '../rules/zones';
import {
  devWispOptions,
  MAX_SCRIPT_WRONG,
  parseScreenParam,
  parseStressParam,
  parseTypeParam,
  stressStep,
  parseWrongParam,
  parseZoneParam,
  resolvePreviewZone,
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

describe('stress mode', () => {
  it('is on only for ?stress=1', () => {
    expect(parseStressParam('1')).toBe(true);
    for (const other of [null, '', '0', 'true', '2', ' 1']) expect(parseStressParam(other), String(other)).toBe(false);
  });

  it('fills a zone once when play starts in it, and again after the title, the results or a restart', () => {
    expect(stressStep(-1, 'playing', 1)).toEqual({ fill: 1, stressedZone: 1 });
    // The same zone is not filled again, also while paused or reading a card.
    expect(stressStep(1, 'playing', 1)).toEqual({ fill: -1, stressedZone: 1 });
    expect(stressStep(1, 'explanation', 1)).toEqual({ fill: -1, stressedZone: 1 });
    expect(stressStep(1, 'paused', 1)).toEqual({ fill: -1, stressedZone: 1 });
    // A new zone is.
    expect(stressStep(0, 'playing', 1)).toEqual({ fill: 1, stressedZone: 1 });
    // Nothing during menus, and the title, the results and the restart question start it over.
    expect(stressStep(-1, 'zoneTransition', 1)).toEqual({ fill: -1, stressedZone: -1 });
    for (const screen of ['title', 'results', 'confirmRestart', 'loading']) {
      expect(stressStep(1, screen, 1)).toEqual({ fill: -1, stressedZone: -1 });
    }
  });
});

describe('resolvePreviewZone', () => {
  const both = (): boolean => true;

  it('picks a zone that has a world but is not in the level', () => {
    expect(resolvePreviewZone(4, LEVEL_ZONES.slice(0, 3), both)).toBe('bellTower');
  });

  it('gives null for a zone in the level (all four are), a zone without a world and no request', () => {
    for (let n = 1; n <= 4; n++) expect(resolvePreviewZone(n, LEVEL_ZONES, both)).toBeNull();
    expect(resolvePreviewZone(4, LEVEL_ZONES.slice(0, 3), () => false)).toBeNull();
    expect(resolvePreviewZone(null, LEVEL_ZONES, both)).toBeNull();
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
    expect(resolveStartZone(3, LEVEL_ZONES, both)).toEqual({ index: 2, fellBack: false });
    expect(resolveStartZone(4, LEVEL_ZONES, both)).toEqual({ index: 3, fellBack: false });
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

describe('parseTypeParam', () => {
  it('accepts the four kit question types', () => {
    for (const type of ['multipleChoice', 'numeric', 'order', 'match'] as const) expect(parseTypeParam(type)).toBe(type);
  });

  it('ignores a missing or unknown value', () => {
    for (const bad of [null, '', 'Numeric', 'multiple', 'wisps', ' order']) expect(parseTypeParam(bad), String(bad)).toBeNull();
  });
});
