import { describe, expect, it } from 'vitest';
import { createSession } from '../src/engine/session';
import type { SessionState } from '../src/engine/session';
import { NOTHING_TO_REVISE, REVISE_BELOW_PERCENT, buildReport, needsRevision, skillStatus } from '../src/report/buildReport';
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

describe('needsRevision', () => {
  it('is true only under 80%: 79% yes, exactly 80% no, 100% no', () => {
    expect(needsRevision({ attempts: 100, correct: 79 })).toBe(true);
    expect(needsRevision({ attempts: 5, correct: 3 })).toBe(true);
    expect(needsRevision({ attempts: 1, correct: 0 })).toBe(true);
    expect(needsRevision({ attempts: 5, correct: 4 })).toBe(false);
    expect(needsRevision({ attempts: 10, correct: 8 })).toBe(false);
    expect(needsRevision({ attempts: 3, correct: 3 })).toBe(false);
    expect(REVISE_BELOW_PERCENT).toBe(80);
  });
});

describe('reportToText weakest skills', () => {
  it('lists only skills under 80%, and never a skill at 100%', () => {
    // a is at 100%, b and c are at 0%. The report keeps all three in `weakest`, the text lists two.
    const report = buildReport(playBySkill(packWithSkills(['a', 'a', 'a', 'b', 'b', 'c']), (skill) => skill === 'a'));
    expect(report.weakest.map((w) => w.skillTag)).toContain('a');
    const text = reportToText(report);
    const listed = text.slice(text.indexOf('Weakest skills:'));
    expect(listed).toContain('1. Revise');
    expect(listed).toContain('2. Revise');
    expect(listed).not.toContain('3. ');
    expect(listed).not.toContain('Keep a fresh');
    expect(listed).not.toContain(' a:');
    expect(listed).not.toContain(NOTHING_TO_REVISE);
  });

  it('says "Nothing to revise, great work" when every skill is at 80% or more', () => {
    const report = buildReport(playBySkill(packWithSkills(['a', 'a', 'a', 'b', 'b', 'b']), () => true));
    expect(report.weakest.length).toBeGreaterThan(0);
    const text = reportToText(report);
    expect(text).toContain('Weakest skills:\nNothing to revise, great work');
    expect(text).not.toMatch(/^\d\. /m);
  });

  it('treats exactly 80% as nothing to revise', () => {
    // Skill a: 4 attempts of 5 would be 80%, built by hand so the counts are exact.
    const base = buildReport(playBySkill(packWithSkills(['a']), () => true));
    const edge = {
      ...base,
      skills: [{ skillTag: 'a', attempts: 5, correct: 4, accuracy: 0.8, status: skillStatus(5, 4) }],
      weakest: [{ skillTag: 'a', attempts: 5, correct: 4, accuracy: 0.8, status: skillStatus(5, 4), tip: 'Keep a fresh.' }],
    };
    expect(reportToText(edge)).toContain(NOTHING_TO_REVISE);
    const under = { ...edge, weakest: [{ ...edge.weakest[0]!, attempts: 100, correct: 79, tip: 'Revise a: x.' }] };
    expect(reportToText(under)).toContain('1. Revise a: x.');
    expect(reportToText(under)).not.toContain(NOTHING_TO_REVISE);
  });

  it('keeps `weakest` in the report itself unchanged, so stored JSON stays the same', () => {
    const report = buildReport(playBySkill(packWithSkills(['a', 'a', 'a', 'b']), (skill) => skill === 'a'));
    expect(report.weakest).toHaveLength(2);
    expect(JSON.parse(reportToJson(report)).weakest).toHaveLength(2);
  });
});
