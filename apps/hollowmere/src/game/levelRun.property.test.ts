import { buildReport, QUESTION_TYPES, validatePack, type Question, type QuestionPack, type QuestionType } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { scriptedResponse } from '../debug/resultsScript';
import { applyAnswer, enterNextZone, startRun, typesForNextPick } from '../rules/progress';
import { LEVEL_ZONES } from '../rules/zones';
import { buildResultsModel } from '../ui/screens/resultsModel';
import { SessionHost } from './SessionHost';

interface QuestionSpec {
  readonly type: QuestionType;
  readonly difficulty: number;
}

/** One question per spec; only the type and difficulty vary. Ids are q0, q1, ... */
function makePack(specs: readonly QuestionSpec[]): QuestionPack {
  return {
    id: 'generated-pack',
    title: 'Generated pack',
    subject: 'other',
    gradeBand: '5-6',
    topic: 'testing',
    sources: [],
    questions: specs.map((spec, i): Question => {
      const base = {
        id: `q${i}`,
        difficulty: spec.difficulty,
        skillTag: `skill${i % 3}`,
        prompt: `Question ${i}?`,
        explanation: 'Because.',
      };
      switch (spec.type) {
        case 'multipleChoice':
          return {
            ...base,
            type: 'multipleChoice',
            options: ['right', 'wrong one', 'wrong two'],
            correctIndex: 0,
            distractorReasons: { '1': 'Not this.', '2': 'Not that.' },
          };
        case 'numeric':
          return { ...base, type: 'numeric', answer: i + 1, tolerance: 0 };
        case 'order':
          return { ...base, type: 'order', items: ['first', 'second', 'third'], correctOrder: [2, 0, 1] };
        case 'match':
          return {
            ...base,
            type: 'match',
            pairs: [
              { left: 'cat', right: 'meow' },
              { left: 'dog', right: 'woof' },
            ],
          };
      }
    }),
  };
}

/** Valid packs of 8 to 16 questions with all four types mixed (any mix, so a zone's wanted types may be missing). */
const arbPack: fc.Arbitrary<QuestionPack> = fc
  .array(
    fc.record({ type: fc.constantFrom(...QUESTION_TYPES), difficulty: fc.integer({ min: 1, max: 5 }) }),
    { minLength: 8, maxLength: 16 },
  )
  .map(makePack)
  .filter((pack) => validatePack(pack).ok);

/** Right and wrong answers in blocks of 6 where every block holds at least one right answer. */
const arbScript: fc.Arbitrary<boolean[]> = fc
  .array(
    fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }).map((block) => (block.some(Boolean) ? block : [true, ...block.slice(1)])),
    { minLength: 1, maxLength: 12 },
  )
  .map((blocks) => blocks.flat());

describe('a level run over the rule modules and the session', () => {
  // Feature: hollowmere-gameplay, Property 10: Any valid pack plays from Zone 1 to the results
  // **Validates: Requirements 3.7, 12.10, 18.5**
  it('reaches levelComplete with the session still active, and the report covers every answer', () => {
    fc.assert(
      fc.property(arbPack, fc.nat({ max: 0xffffffff }), arbScript, (pack, seed, script) => {
        const host = new SessionHost();
        host.start(pack, seed, LEVEL_ZONES[0]!.types);
        let progress = startRun();
        const zonesSeen = new Set<number>([0]);
        let given = 0;

        // The script is followed in order, with right answers after its end, so the run always ends.
        while (!progress.levelComplete) {
          const question = host.state.current?.question;
          // The session never runs dry: repeat rounds refill it (requirement 3.7).
          if (question === undefined) throw new Error('the session finished before the level did');
          if (given > 60 + script.length) throw new Error('the level did not end');
          const correct = script[given] ?? true;
          const entry = host.answer(scriptedResponse(question, correct), typesForNextPick(progress, correct));
          expect(entry.correct).toBe(correct);
          given += 1;
          const applied = applyAnswer(progress, entry.correct);
          progress = applied.outcome === 'zoneComplete' ? enterNextZone(applied.progress) : applied.progress;
          zonesSeen.add(progress.zoneIndex);
        }

        // Every listed zone was played, in order, and the quotas add up.
        expect([...zonesSeen]).toEqual(LEVEL_ZONES.map((_, i) => i));
        expect(progress.quotaAnswers).toBe(LEVEL_ZONES.reduce((sum, zone) => sum + zone.quota, 0));

        // The session is still active and its log holds exactly the answers given.
        expect(host.state.status).toBe('active');
        expect(host.state.log).toHaveLength(given);

        // The report and the results model cover every answer.
        const report = buildReport(host.state);
        expect(report.answered).toBe(given);
        expect(report.skills.reduce((sum, skill) => sum + skill.attempts, 0)).toBe(given);
        const model = buildResultsModel(report, { seanceUrl: '', remotePackId: null });
        expect(model.skills).toHaveLength(report.skills.length);
      }),
      { numRuns: 150 },
    );
  });
});
