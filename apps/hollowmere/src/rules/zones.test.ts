import { describe, expect, it } from 'vitest';
import { LEVEL_ZONES, TOTAL_QUOTA, ZONES } from './zones';

describe('ZONES', () => {
  it('has quotas that sum to TOTAL_QUOTA = 10', () => {
    expect(TOTAL_QUOTA).toBe(10);
    expect(ZONES.reduce((sum, z) => sum + z.quota, 0)).toBe(TOTAL_QUOTA);
  });

  it('starts at 0, 0.2, 0.5 and 0.7', () => {
    expect(ZONES.map((z) => z.startTimeOfDay)).toEqual([0, 0.2, 0.5, 0.7]);
  });

  it('starts each zone at 0.1 times the quotas of the earlier zones', () => {
    let earlier = 0;
    for (const zone of ZONES) {
      expect(zone.startTimeOfDay).toBeCloseTo(0.1 * earlier, 10);
      earlier += zone.quota;
    }
  });

  it('matches the design table for quota, types, skeletons, wax and wisp speed', () => {
    expect(ZONES.map((z) => z.quota)).toEqual([2, 3, 2, 3]);
    expect(ZONES.map((z) => z.skeletonCap)).toEqual([0, 3, 2, 2]);
    expect(ZONES.map((z) => z.wrongAnswerWax)).toEqual([0, 5, 5, 5]);
    expect(ZONES.map((z) => z.wispMaxSpeed)).toEqual([0.5, 1.2, 1.2, 1.2]);
    expect(ZONES[0].types).toEqual(['multipleChoice']);
    expect(ZONES[1].types).toEqual(['multipleChoice']);
    expect([...ZONES[2].types].sort()).toEqual(['match', 'numeric', 'order']);
    expect([...ZONES[3].types].sort()).toEqual(['match', 'multipleChoice', 'numeric', 'order']);
  });

  it('has the four zone names in order', () => {
    expect(ZONES.map((z) => z.name)).toEqual(['Graveyard Gate', 'Market Street', 'The Crypt', 'Bell Tower']);
  });
});

describe('LEVEL_ZONES', () => {
  it('lists all four zones in order (requirement 12.1) and their quotas add up to TOTAL_QUOTA', () => {
    expect(LEVEL_ZONES.map((z) => z.id)).toEqual(['graveyardGate', 'marketStreet', 'crypt', 'bellTower']);
    LEVEL_ZONES.forEach((zone, i) => expect(zone).toBe(ZONES[i]));
    expect(LEVEL_ZONES.reduce((sum, z) => sum + z.quota, 0)).toBe(TOTAL_QUOTA);
  });
});
