import { validatePack, type Question, type QuestionType } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcase from '@hlk/kit/content/showcase-fractions.json';

function countBy(questions: readonly Question[], type: QuestionType): Question[] {
  return questions.filter((q) => q.type === type);
}

describe('showcase pack', () => {
  const result = validatePack(showcase);

  it('passes validatePack', () => {
    expect(result.ok, result.ok ? '' : result.errors.map((e) => e.message).join('\n')).toBe(true);
  });

  it('is a grade 5-6 math pack titled Fractions with an OpenStax source', () => {
    if (!result.ok) throw new Error('invalid showcase pack');
    const { pack } = result;
    expect(pack.title).toBe('Fractions');
    expect(pack.gradeBand).toBe('5-6');
    expect(pack.subject).toBe('math');
    expect(pack.sources.length).toBeGreaterThan(0);
    for (const source of pack.sources) {
      expect(source.url).toContain('openstax.org');
      expect(source.license).toBe('CC BY 4.0');
    }
  });

  it('has 14 questions with the planned type and difficulty counts', () => {
    if (!result.ok) throw new Error('invalid showcase pack');
    const qs = result.pack.questions;
    expect(qs).toHaveLength(14);
    const mc = countBy(qs, 'multipleChoice');
    expect(mc).toHaveLength(8);
    expect(mc.filter((q) => q.difficulty === 1)).toHaveLength(4);
    expect(mc.filter((q) => q.difficulty === 2)).toHaveLength(2);
    expect(mc.filter((q) => q.difficulty === 3)).toHaveLength(2);
    for (const type of ['numeric', 'order', 'match'] as const) {
      const group = countBy(qs, type);
      expect(group.map((q) => q.difficulty).sort(), type).toEqual([2, 3]);
    }
  });

  it('covers the four fraction skills', () => {
    if (!result.ok) throw new Error('invalid showcase pack');
    const tags = new Set(result.pack.questions.map((q) => q.skillTag));
    expect([...tags].sort()).toEqual([
      'add-unlike-denominators',
      'compare-fractions',
      'equivalent-fractions',
      'fraction-of-a-number',
    ]);
  });

  it('gives every wrong multiple choice option a reason', () => {
    if (!result.ok) throw new Error('invalid showcase pack');
    for (const q of result.pack.questions) {
      if (q.type !== 'multipleChoice') continue;
      const wrong = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
      expect(Object.keys(q.distractorReasons).sort(), q.id).toEqual(wrong.map(String).sort());
    }
  });
});
