import { buildReport, validatePack } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import { SessionHost } from '../game/SessionHost';
import { LEVEL_ZONES, ZONES } from '../rules/zones';
import { playScriptedRun } from './resultsScript';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const pack = validated.pack;

const LEVEL_QUOTA = LEVEL_ZONES.reduce((sum, zone) => sum + zone.quota, 0);

function run(seed: number, wrong: number) {
  const host = new SessionHost();
  host.start(pack, seed, ZONES[0].types);
  const given = playScriptedRun(host, wrong);
  return { host, given };
}

describe('the scripted results run', () => {
  it('with no wrong answers, ends the level with right answers only and a full star report', () => {
    const { host, given } = run(1, 0);
    expect(given).toBe(LEVEL_QUOTA);
    const report = buildReport(host.state);
    expect(report.answered).toBe(LEVEL_QUOTA);
    expect(report.accuracy).toBe(1);
  });

  it('puts the wrong answers first, then ends the level', () => {
    const { host, given } = run(1, 2);
    expect(given).toBe(LEVEL_QUOTA + 2);
    expect(host.state.log.slice(0, 2).map((entry) => entry.correct)).toEqual([false, false]);
    expect(host.state.log.slice(2).every((entry) => entry.correct)).toBe(true);
    expect(host.state.status).toBe('active');
  });
});
