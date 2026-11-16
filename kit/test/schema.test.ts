import { describe, expect, it } from 'vitest';
import fractionsJson from './fixtures/fractions-grade5.json';
import photosynthesisJson from './fixtures/photosynthesis.json';
import {
  questionPackSchema,
  questionSchema,
  toJsonSchema,
  type MultipleChoiceQuestion,
  type QuestionPack,
} from '../src/schema/pack';

const fixtures: Array<{ name: string; json: unknown; minQuestions: number }> = [
  { name: 'fractions-grade5', json: fractionsJson, minQuestions: 12 },
  { name: 'photosynthesis', json: photosynthesisJson, minQuestions: 10 },
];

function parse(json: unknown): QuestionPack {
  return questionPackSchema.parse(json);
}

describe.each(fixtures)('fixture $name', ({ json, minQuestions }) => {
  it('parses with the pack schema', () => {
    const result = questionPackSchema.safeParse(json);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it('has enough questions, several difficulty levels and cited sources', () => {
    const pack = parse(json);
    expect(pack.questions.length).toBeGreaterThanOrEqual(minQuestions);
    expect(new Set(pack.questions.map((q) => q.difficulty)).size).toBeGreaterThanOrEqual(2);
    expect(pack.sources.length).toBeGreaterThan(0);
    expect(new Set(pack.questions.map((q) => q.id)).size).toBe(pack.questions.length);
  });

  it('keeps prompts within 220 characters and explanations within 200', () => {
    for (const q of parse(json).questions) {
      expect(q.prompt.length, q.id).toBeLessThanOrEqual(220);
      expect(q.explanation.length, q.id).toBeLessThanOrEqual(200);
    }
  });

  it('gives every wrong multiple choice option a reason and none to the right one', () => {
    const mcs = parse(json).questions.filter(
      (q): q is MultipleChoiceQuestion => q.type === 'multipleChoice',
    );
    expect(mcs.length).toBeGreaterThan(0);
    for (const q of mcs) {
      expect(q.correctIndex, q.id).toBeLessThan(q.options.length);
      const wrong = q.options.map((_, i) => String(i)).filter((i) => i !== String(q.correctIndex));
      expect(Object.keys(q.distractorReasons).sort(), q.id).toEqual(wrong.sort());
    }
  });

  it('uses permutations for order questions', () => {
    for (const q of parse(json).questions) {
      if (q.type !== 'order') continue;
      expect([...q.correctOrder].sort((a, b) => a - b), q.id).toEqual(q.items.map((_, i) => i));
    }
  });
});

describe('fractions fixture coverage', () => {
  it('uses all four question types and all four skills', () => {
    const pack = parse(fractionsJson);
    expect(new Set(pack.questions.map((q) => q.type))).toEqual(
      new Set(['multipleChoice', 'numeric', 'order', 'match']),
    );
    expect(new Set(pack.questions.map((q) => q.skillTag))).toEqual(
      new Set([
        'equivalent-fractions',
        'add-unlike-denominators',
        'fraction-of-a-number',
        'compare-fractions',
      ]),
    );
  });
});

describe('schema rejections', () => {
  const mc = {
    id: 'q1',
    type: 'multipleChoice',
    difficulty: 1,
    skillTag: 's',
    prompt: 'p',
    explanation: 'e',
    options: ['a', 'b', 'c'],
    correctIndex: 0,
    distractorReasons: { '1': 'x', '2': 'y' },
  };

  it('accepts a minimal multiple choice question', () => {
    expect(questionSchema.safeParse(mc).success).toBe(true);
  });

  it('rejects difficulty outside 1 to 5', () => {
    expect(questionSchema.safeParse({ ...mc, difficulty: 0 }).success).toBe(false);
    expect(questionSchema.safeParse({ ...mc, difficulty: 6 }).success).toBe(false);
  });

  it('rejects fewer than 3 or more than 5 options', () => {
    expect(questionSchema.safeParse({ ...mc, options: ['a', 'b'] }).success).toBe(false);
    expect(
      questionSchema.safeParse({ ...mc, options: ['a', 'b', 'c', 'd', 'e', 'f'] }).success,
    ).toBe(false);
  });

  it('rejects an unknown question type and unknown fields', () => {
    expect(questionSchema.safeParse({ ...mc, type: 'trueFalse' }).success).toBe(false);
    expect(questionSchema.safeParse({ ...mc, hint: 'psst' }).success).toBe(false);
  });

  it('rejects a bad source url and a bad grade band', () => {
    const pack = parse(fractionsJson);
    const badUrl = { ...pack, sources: [{ title: 't', url: 'not a url', license: 'CC BY 4.0' }] };
    expect(questionPackSchema.safeParse(badUrl).success).toBe(false);
    expect(questionPackSchema.safeParse({ ...pack, gradeBand: 'fifth' }).success).toBe(false);
  });
});

describe('toJsonSchema', () => {
  it('describes a pack object with its required fields', () => {
    const schema = toJsonSchema() as { type?: string; required?: string[] };
    expect(schema.type).toBe('object');
    expect(schema.required).toEqual(
      expect.arrayContaining(['id', 'title', 'subject', 'gradeBand', 'topic', 'sources', 'questions']),
    );
  });

  it('is plain JSON', () => {
    expect(() => JSON.parse(JSON.stringify(toJsonSchema()))).not.toThrow();
  });
});
