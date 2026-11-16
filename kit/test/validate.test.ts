import { describe, expect, it } from 'vitest';
import fractionsJson from './fixtures/fractions-grade5.json';
import photosynthesisJson from './fixtures/photosynthesis.json';
import { findUnsafeWords } from '../src/validate/contentFilter';
import { validatePack } from '../src/validate/validatePack';
import type { ValidationErrorCode } from '../src/validate/types';

type Json = Record<string, any>;

/** Eight clean questions covering two difficulty levels, one of each type mixed in. */
function basePack(): Json {
  const mc = (n: number, difficulty: number): Json => ({
    id: `mc-${n}`,
    type: 'multipleChoice',
    difficulty,
    skillTag: 'skill',
    prompt: `Question ${n}?`,
    explanation: 'Because it is.',
    options: ['one', 'two', 'three'],
    correctIndex: 0,
    distractorReasons: { '1': 'not two', '2': 'not three' },
  });
  return {
    id: 'pack-1',
    title: 'Test pack',
    subject: 'math',
    gradeBand: '5-6',
    topic: 'testing',
    sources: [],
    questions: [
      mc(1, 1),
      mc(2, 1),
      mc(3, 1),
      mc(4, 2),
      mc(5, 2),
      mc(6, 2),
      {
        id: 'num-1',
        type: 'numeric',
        difficulty: 2,
        skillTag: 'skill',
        prompt: 'Half of one?',
        explanation: 'Halves.',
        answer: '1/2',
        tolerance: 0,
      },
      {
        id: 'ord-1',
        type: 'order',
        difficulty: 1,
        skillTag: 'skill',
        prompt: 'Order them',
        explanation: 'Small to big.',
        items: ['b', 'c', 'a'],
        correctOrder: [2, 0, 1],
      },
      {
        id: 'mat-1',
        type: 'match',
        difficulty: 1,
        skillTag: 'skill',
        prompt: 'Match them',
        explanation: 'Pairs.',
        pairs: [
          { left: 'a', right: '1' },
          { left: 'b', right: '2' },
        ],
      },
    ],
  };
}

function codes(input: unknown): ValidationErrorCode[] {
  const result = validatePack(input);
  return result.ok ? [] : result.errors.map((e) => e.code);
}

function withQuestion(index: number, patch: Json): Json {
  const pack = basePack();
  pack.questions[index] = { ...pack.questions[index], ...patch };
  return pack;
}

describe('validatePack', () => {
  it('accepts a clean pack and returns it', () => {
    const result = validatePack(basePack());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.pack.id).toBe('pack-1');
  });

  it.each([
    ['fractions-grade5', fractionsJson],
    ['photosynthesis', photosynthesisJson],
  ])('accepts the %s fixture', (_name, json) => {
    const result = validatePack(json);
    expect(result.ok, result.ok ? '' : result.errors.map((e) => e.message).join('\n')).toBe(true);
  });

  it('reports structural problems with a readable path', () => {
    const result = validatePack({ ...basePack(), gradeBand: 'fifth' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.code).toBe('schema');
      expect(result.errors[0]?.message).toContain('gradeBand');
    }
  });

  it.each([null, undefined, 42, 'text', [], {}])('rejects non pack input %j without throwing', (input) => {
    expect(validatePack(input).ok).toBe(false);
  });

  describe('multiple choice', () => {
    it('rejects a correctIndex that is not an option', () => {
      expect(codes(withQuestion(0, { correctIndex: 3 }))).toContain('mc-correct-index-out-of-range');
    });

    it('rejects duplicate options ignoring case and spaces', () => {
      const c = codes(withQuestion(0, { options: ['Cat', ' cat ', 'dog'] }));
      expect(c).toContain('mc-duplicate-options');
    });

    it('rejects equivalent fractions as duplicates and says more than one would be correct', () => {
      const pack = withQuestion(0, {
        options: ['1/2', '2/4', '3/4'],
        correctIndex: 0,
        distractorReasons: { '1': 'x', '2': 'y' },
      });
      const result = validatePack(pack);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        const dup = result.errors.find((e) => e.code === 'mc-duplicate-options');
        expect(dup?.message).toContain('more than one option would be correct');
      }
    });

    it('treats 0.5 and 1/2 as the same option', () => {
      expect(codes(withQuestion(0, { options: ['0.5', '1/2', '3/4'] }))).toContain('mc-duplicate-options');
    });

    it('rejects a distractor reason for the correct option', () => {
      const c = codes(withQuestion(0, { distractorReasons: { '0': 'oops', '1': 'a', '2': 'b' } }));
      expect(c).toContain('mc-reason-for-correct-option');
    });

    it('rejects a distractor reason key that is not an option index', () => {
      const c = codes(withQuestion(0, { distractorReasons: { '1': 'a', '2': 'b', '9': 'c' } }));
      expect(c).toContain('mc-reason-bad-key');
    });

    it('rejects a wrong option without a reason', () => {
      expect(codes(withQuestion(0, { distractorReasons: { '1': 'a' } }))).toContain('mc-missing-reason');
    });

    it('accepts reasons keyed by the wrong options when the correct one is not first', () => {
      const pack = withQuestion(0, { correctIndex: 2, distractorReasons: { '0': 'a', '1': 'b' } });
      expect(validatePack(pack).ok).toBe(true);
    });
  });

  describe('numeric', () => {
    it.each(['3/4', '1 1/2', '0.75', '-2', '7'])('accepts the answer %s', (answer) => {
      expect(validatePack(withQuestion(6, { answer })).ok).toBe(true);
    });

    it('accepts a number answer', () => {
      expect(validatePack(withQuestion(6, { answer: 0.5 })).ok).toBe(true);
    });

    it.each(['abc', '1/0', '1//2', '12 apples'])('rejects the answer %s', (answer) => {
      expect(codes(withQuestion(6, { answer }))).toContain('numeric-answer-unparseable');
    });
  });

  describe('order', () => {
    it('accepts a full permutation', () => {
      expect(validatePack(withQuestion(7, { correctOrder: [1, 2, 0] })).ok).toBe(true);
    });

    it('rejects a repeated index', () => {
      expect(codes(withQuestion(7, { correctOrder: [0, 0, 1] }))).toContain('order-not-permutation');
    });

    it('rejects an index outside the items', () => {
      expect(codes(withQuestion(7, { correctOrder: [0, 1, 3] }))).toContain('order-not-permutation');
    });

    it('rejects a wrong length', () => {
      expect(codes(withQuestion(7, { correctOrder: [0, 1] }))).toContain('order-not-permutation');
      expect(codes(withQuestion(7, { correctOrder: [0, 1, 2, 2] }))).toContain('order-not-permutation');
    });
  });

  describe('match', () => {
    it('rejects duplicate left values', () => {
      const pairs = [
        { left: 'a', right: '1' },
        { left: ' A ', right: '2' },
      ];
      expect(codes(withQuestion(8, { pairs }))).toContain('match-duplicate-left');
    });

    it('rejects duplicate right values', () => {
      const pairs = [
        { left: 'a', right: '1/2' },
        { left: 'b', right: '2/4' },
      ];
      expect(codes(withQuestion(8, { pairs }))).toContain('match-duplicate-right');
    });
  });

  describe('text length', () => {
    it('accepts exactly 220 and 200 characters', () => {
      expect(validatePack(withQuestion(0, { prompt: 'p'.repeat(220), explanation: 'e'.repeat(200) })).ok).toBe(true);
    });

    it('rejects a prompt over 220 characters', () => {
      expect(codes(withQuestion(0, { prompt: 'p'.repeat(221) }))).toContain('prompt-too-long');
    });

    it('rejects an explanation over 200 characters', () => {
      expect(codes(withQuestion(0, { explanation: 'e'.repeat(201) }))).toContain('explanation-too-long');
    });
  });

  describe('pack shape', () => {
    it('rejects fewer than 8 questions', () => {
      const pack = basePack();
      pack.questions = pack.questions.slice(0, 7);
      expect(codes(pack)).toContain('too-few-questions');
    });

    it('accepts exactly 8 questions', () => {
      const pack = basePack();
      pack.questions = pack.questions.slice(0, 8);
      expect(validatePack(pack).ok).toBe(true);
    });

    it('rejects a pack with a single difficulty level', () => {
      const pack = basePack();
      pack.questions = pack.questions.map((q: Json) => ({ ...q, difficulty: 3 }));
      expect(codes(pack)).toContain('too-few-difficulty-levels');
    });

    it('rejects duplicate question ids', () => {
      expect(codes(withQuestion(1, { id: 'mc-1' }))).toContain('duplicate-question-id');
    });
  });

  describe('content filter', () => {
    it('rejects unsafe words in a prompt, with the path', () => {
      const result = validatePack(withQuestion(0, { prompt: 'What the fuck is a noun?' }));
      expect(result.ok).toBe(false);
      if (!result.ok) {
        const e = result.errors.find((x) => x.code === 'unsafe-content');
        expect(e?.path).toBe('questions[0].prompt');
      }
    });

    it('rejects unsafe words in options and in the title', () => {
      expect(codes(withQuestion(0, { options: ['shit', 'two', 'three'] }))).toContain('unsafe-content');
      expect(codes({ ...basePack(), title: 'Gory facts' })).toContain('unsafe-content');
    });

    it('matches whole words only', () => {
      expect(findUnsafeWords('A classic assassin in Scunthorpe, with a grape and a therapist')).toEqual([]);
      expect(findUnsafeWords('Shit happens. SHIT!')).toEqual(['shit']);
    });
  });
});
