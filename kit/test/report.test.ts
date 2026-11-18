import { describe, expect, it } from 'vitest';
import { createSession } from '../src/engine/session';
import type { SessionState } from '../src/engine/session';
import { buildReport, skillStatus } from '../src/report/buildReport';
import { reportToJson, reportToText } from '../src/report/summary';
import type { QuestionPack } from '../src/schema/pack';
import { answerCurrent, makePack } from './helpers/sessionHelpers';

/** Pack where question i has skill `skills[i]`. */
function packWithSkills(skills: readonly string[]): QuestionPack {
  const pack = makePack(skills.map(() => 3));
  return {
    ...pack,
    questions: pack.questions.map((q, i) => ({ ...q, skillTag: skills[i] ?? 'x', explanation: `Explain ${skills[i]}.` })),
  };
}

/** Answer every question of the session, right or wrong by the given function of the skill tag. */
function playBySkill(pack: QuestionPack, isRight: (skillTag: string, step: number) => boolean): SessionState {
  let state = createSession(pack, { seed: 1, comebackGap: 0 });
  let step = 0;
  while (state.current !== null) {
    state = answerCurrent(state, isRight(state.current.question.skillTag, step));
    step++;
  }
  return state;
}

describe('skillStatus', () => {
  it('is mastered at 80% with 3 or more attempts', () => {
    expect(skillStatus(5, 4)).toBe('mastered');
    expect(skillStatus(3, 3)).toBe('mastered');
  });

  it('is not mastered with fewer than 3 attempts', () => {
    expect(skillStatus(2, 2)).toBe('practising');
    expect(skillStatus(1, 1)).toBe('practising');
  });

  it('is needs help under 50% and practising at exactly 50%', () => {
    expect(skillStatus(3, 1)).toBe('needs help');
    expect(skillStatus(1, 0)).toBe('needs help');
    expect(skillStatus(2, 1)).toBe('practising');
    expect(skillStatus(5, 3)).toBe('practising');
  });
});

describe('buildReport', () => {
  it('counts attempts, correct answers and accuracy per skill', () => {
    const pack = packWithSkills(['a', 'a', 'a', 'a', 'b', 'b', 'c']);
    const state = playBySkill(pack, (skill) => skill !== 'c');
    const report = buildReport(state);
    expect(report.finished).toBe(true);
    const a = report.skills.find((s) => s.skillTag === 'a');
    expect(a).toMatchObject({ attempts: 4, correct: 4, accuracy: 1, status: 'mastered' });
    const b = report.skills.find((s) => s.skillTag === 'b');
    expect(b).toMatchObject({ attempts: 2, correct: 2, status: 'practising' });
    const c = report.skills.find((s) => s.skillTag === 'c');
    expect(c?.correct).toBe(0);
    expect(c?.status).toBe('needs help');
    expect(report.answered).toBe(state.log.length);
    expect(report.score).toBe(state.score);
    expect(report.longestStreak).toBe(state.longestStreak);
  });

  it('lists the three weakest skills, weakest first, with a tip from the missed question', () => {
    const pack = packWithSkills(['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd']);
    const accuracyBySkill: Record<string, boolean> = { a: true, b: true, c: false, d: false };
    const seen = new Map<string, number>();
    const state = playBySkill(pack, (skill) => {
      const n = (seen.get(skill) ?? 0) + 1;
      seen.set(skill, n);
      // b: right once, wrong once. c and d: always wrong. a: always right.
      if (skill === 'b') return n === 1;
      return accuracyBySkill[skill] ?? true;
    });
    const report = buildReport(state);
    expect(report.weakest).toHaveLength(3);
    expect(report.weakest.map((w) => w.skillTag)).toEqual(['c', 'd', 'b']);
    expect(report.weakest[0]?.tip).toBe('Revise c: Explain c.');
    for (const w of report.weakest) expect(w.tip).not.toContain('\n');
  });

  it('uses a generic tip for a skill without a missed question', () => {
    const state = playBySkill(packWithSkills(['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a']), () => true);
    const report = buildReport(state);
    expect(report.weakest).toHaveLength(1);
    expect(report.weakest[0]?.tip).toMatch(/a/);
  });

  it('handles a session with no answers', () => {
    const report = buildReport(createSession(makePack([1, 2, 3]), { seed: 1 }));
    expect(report.answered).toBe(0);
    expect(report.accuracy).toBe(0);
    expect(report.skills).toEqual([]);
    expect(report.weakest).toEqual([]);
    expect(report.finished).toBe(false);
  });

  it('does not change the session', () => {
    const state = playBySkill(packWithSkills(['a', 'b', 'c']), () => false);
    const before = JSON.stringify(state);
    buildReport(state);
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('report serialisation', () => {
  const report = buildReport(playBySkill(packWithSkills(['a', 'a', 'a', 'b', 'b', 'c']), (skill) => skill === 'a'));

  it('round trips through JSON', () => {
    expect(JSON.parse(reportToJson(report))).toEqual(report);
    expect(JSON.parse(reportToJson(report, 2))).toEqual(report);
  });

  it('writes a short text summary with skills and the weakest skills', () => {
    const text = reportToText(report);
    expect(text).toContain('Test pack');
    expect(text).toContain('- a: mastered (3/3, 100%)');
    // Missed questions come back once, so b (2 questions) has 4 attempts.
    expect(text).toContain('- b: needs help (0/4, 0%)');
    expect(text).toContain('Weakest skills:');
    expect(text).toContain('1. Revise');
    expect(text.split('\n').length).toBeLessThan(20);
  });

  it('says so when nothing was answered', () => {
    const text = reportToText(buildReport(createSession(makePack([1, 2]), { seed: 1 })));
    expect(text).toContain('No questions were answered yet.');
    expect(text).toContain('not finished');
  });
});
