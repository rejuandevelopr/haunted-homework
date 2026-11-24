import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildReport, skillStatus } from '../src/report/buildReport';
import { reportToJson, reportToText } from '../src/report/summary';
import { makePack, playSession } from './helpers/sessionHelpers';

const RUNS = { numRuns: 300 };

const difficultiesArb = fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 20 });
const answersArb = fc.array(fc.boolean(), { minLength: 1, maxLength: 60 });

/** A finished session played with random answers, as its final state. */
const finalStateArb = fc
  .tuple(difficultiesArb, fc.integer(), answersArb)
  .map(([difficulties, seed, answers]) => {
    const states = playSession(makePack(difficulties), { seed }, answers);
    return states[states.length - 1]!;
  });

describe('report properties', () => {
  /**
   * Property: skill totals add up to the session log, and each skill is consistent.
   * **Validates: Requirements 5**
   */
  it('per skill counts are consistent with the log', () => {
    fc.assert(
      fc.property(finalStateArb, (state) => {
        const report = buildReport(state);
        expect(report.answered).toBe(state.log.length);
        expect(report.skills.reduce((n, s) => n + s.attempts, 0)).toBe(state.log.length);
        expect(report.skills.reduce((n, s) => n + s.correct, 0)).toBe(report.correct);
        expect(report.correct).toBe(state.log.filter((e) => e.correct).length);
        for (const s of report.skills) {
          expect(s.attempts).toBeGreaterThan(0);
          expect(s.correct).toBeLessThanOrEqual(s.attempts);
          expect(s.accuracy).toBeCloseTo(s.correct / s.attempts, 12);
          expect(s.accuracy).toBeGreaterThanOrEqual(0);
          expect(s.accuracy).toBeLessThanOrEqual(1);
        }
      }),
      RUNS,
    );
  });

  /**
   * Property: status follows the thresholds for any counts.
   * **Validates: Requirements 5**
   */
  it('status matches the 80% / 3 attempts / 50% rules', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 200 }), fc.nat(200), (attempts, rawCorrect) => {
        const correct = Math.min(rawCorrect, attempts);
        const accuracy = correct / attempts;
        const status = skillStatus(attempts, correct);
        if (status === 'mastered') {
          expect(attempts).toBeGreaterThanOrEqual(3);
          expect(accuracy).toBeGreaterThanOrEqual(0.8);
        }
        if (attempts >= 3 && accuracy >= 0.8) expect(status).toBe('mastered');
        if (accuracy < 0.5) expect(status).toBe('needs help');
        if (status === 'needs help') expect(accuracy).toBeLessThan(0.5);
      }),
      RUNS,
    );
  });

  /**
   * Property: the weakest list has at most 3 distinct skills, ordered weakest first,
   * and no skill outside the list is weaker than one inside it.
   * **Validates: Requirements 5**
   */
  it('weakest skills are the three lowest by accuracy, each with a one line tip', () => {
    fc.assert(
      fc.property(finalStateArb, (state) => {
        const report = buildReport(state);
        expect(report.weakest).toHaveLength(Math.min(3, report.skills.length));
        expect(new Set(report.weakest.map((w) => w.skillTag)).size).toBe(report.weakest.length);
        for (let i = 1; i < report.weakest.length; i++) {
          expect(report.weakest[i]!.accuracy).toBeGreaterThanOrEqual(report.weakest[i - 1]!.accuracy);
        }
        const listed = new Set(report.weakest.map((w) => w.skillTag));
        const worstListed = Math.max(0, ...report.weakest.map((w) => w.accuracy));
        for (const s of report.skills) {
          if (!listed.has(s.skillTag)) expect(s.accuracy).toBeGreaterThanOrEqual(worstListed);
        }
        for (const w of report.weakest) {
          expect(w.tip.length).toBeGreaterThan(0);
          expect(w.tip).not.toMatch(/[\r\n]/);
        }
      }),
      RUNS,
    );
  });

  /**
   * Property: the report survives JSON and the text summary always mentions every skill.
   * **Validates: Requirements 5**
   */
  it('serialises to JSON and to text', () => {
    fc.assert(
      fc.property(finalStateArb, (state) => {
        const report = buildReport(state);
        expect(JSON.parse(reportToJson(report))).toEqual(report);
        const text = reportToText(report);
        for (const s of report.skills) expect(text).toContain(`- ${s.skillTag}: ${s.status}`);
        // The revision list holds exactly the weakest skills under 80%, in order, or the "nothing" line.
        const revise = report.weakest.filter((w) => w.correct / w.attempts < 0.8);
        const section = text.slice(text.indexOf('\nWeakest skills:\n') + '\nWeakest skills:\n'.length);
        if (report.skills.length === 0) return;
        if (revise.length === 0) expect(section).toBe('Nothing to revise, great work');
        else expect(section).toBe(revise.map((w, i) => `${i + 1}. ${w.tip}`).join('\n'));
      }),
      RUNS,
    );
  });
});
