import { describe, expect, it } from 'vitest';
import { applyAnswer, enterNextZone, startRun, startRunAt, typesForNextPick } from './progress';
import { LEVEL_ZONES, TOTAL_QUOTA, ZONES } from './zones';

describe('progress', () => {
  it('starts in Zone 1 with nothing answered', () => {
    expect(startRun()).toEqual({ zoneIndex: 0, correctInZone: 0, quotaAnswers: 0, levelComplete: false });
  });

  it('startRunAt counts the quotas of the earlier zones, and falls back to Zone 1 for a bad index', () => {
    expect(startRunAt(0)).toEqual(startRun());
    expect(startRunAt(1)).toEqual({ zoneIndex: 1, correctInZone: 0, quotaAnswers: ZONES[0].quota, levelComplete: false });
    for (const bad of [-1, 1.5, Number.NaN, LEVEL_ZONES.length, 99]) expect(startRunAt(bad)).toEqual(startRun());
  });

  it('counts a correct answer and ignores a wrong one', () => {
    const wrong = applyAnswer(startRun(), false);
    expect(wrong.outcome).toBe('none');
    expect(wrong.progress).toEqual(startRun());

    const right = applyAnswer(startRun(), true);
    expect(right.outcome).toBe('counted');
    expect(right.progress.correctInZone).toBe(1);
    expect(right.progress.quotaAnswers).toBe(1);
  });

  it('completes Zone 1 on the second correct answer and enters Zone 2 after the transition', () => {
    const first = applyAnswer(startRun(), true).progress;
    const second = applyAnswer(first, true);
    expect(second.outcome).toBe('zoneComplete');
    // Further correct answers add nothing until the next zone starts.
    expect(applyAnswer(second.progress, true)).toEqual({ progress: second.progress, outcome: 'none' });

    const zone2 = enterNextZone(second.progress);
    expect(zone2).toEqual({ zoneIndex: 1, correctInZone: 0, quotaAnswers: 2, levelComplete: false });
  });

  it('does not enter the next zone before the current one is complete', () => {
    const half = applyAnswer(startRun(), true).progress;
    expect(enterNextZone(half)).toBe(half);
  });

  it('gives levelComplete when the last listed zone meets its quota', () => {
    let p = startRun();
    let outcome = 'none';
    for (let z = 0; z < LEVEL_ZONES.length; z++) {
      const quota = ZONES[z]?.quota ?? 0;
      for (let i = 0; i < quota; i++) {
        const step = applyAnswer(p, true);
        p = step.progress;
        outcome = step.outcome;
      }
      if (z < LEVEL_ZONES.length - 1) p = enterNextZone(p);
    }
    expect(outcome).toBe('levelComplete');
    expect(p.levelComplete).toBe(true);
    expect(enterNextZone(p)).toBe(p);
    expect(applyAnswer(p, true).outcome).toBe('none');
  });

  it('completing Market Street is a zone change into The Crypt, and the Crypt is a zone change into the Bell Tower', () => {
    let p = startRunAt(1);
    for (let i = 0; i < ZONES[1].quota - 1; i++) p = applyAnswer(p, true).progress;
    expect(typesForNextPick(p, true)).toEqual(ZONES[2].types);
    const last = applyAnswer(p, true);
    expect(last.outcome).toBe('zoneComplete');
    const crypt = enterNextZone(last.progress);
    expect(crypt).toEqual({ zoneIndex: 2, correctInZone: 0, quotaAnswers: ZONES[0].quota + ZONES[1].quota, levelComplete: false });
    const first = applyAnswer(crypt, true);
    expect(first.outcome).toBe('counted');
    const second = applyAnswer(first.progress, true);
    expect(second.outcome).toBe('zoneComplete');
    expect(typesForNextPick(first.progress, true)).toEqual(ZONES[3].types);
    const tower = enterNextZone(second.progress);
    expect(tower).toEqual({ zoneIndex: 3, correctInZone: 0, quotaAnswers: TOTAL_QUOTA - ZONES[3].quota, levelComplete: false });
  });

  it('only the third Bell Tower answer ends the level, and the Bell Tower keeps its own types', () => {
    let p = startRunAt(3);
    for (let i = 0; i < ZONES[3].quota - 1; i++) {
      expect(typesForNextPick(p, true)).toEqual(ZONES[3].types);
      const step = applyAnswer(p, true);
      expect(step.outcome).toBe('counted');
      p = step.progress;
    }
    expect(typesForNextPick(p, true)).toEqual(ZONES[3].types);
    const last = applyAnswer(p, true);
    expect(last.outcome).toBe('levelComplete');
    expect(last.progress.quotaAnswers).toBe(TOTAL_QUOTA);
  });

  it('picks the next zone types only for the correct answer that meets a quota', () => {
    const start = startRun();
    expect(typesForNextPick(start, true)).toEqual(ZONES[0].types);
    expect(typesForNextPick(start, false)).toEqual(ZONES[0].types);

    const oneLeft = applyAnswer(start, true).progress;
    expect(typesForNextPick(oneLeft, false)).toEqual(ZONES[0].types);
    expect(typesForNextPick(oneLeft, true)).toEqual(LEVEL_ZONES[1]?.types);
  });
});
