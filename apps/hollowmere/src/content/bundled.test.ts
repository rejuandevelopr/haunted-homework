import { validatePack, type Question, type QuestionPack, type QuestionType } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { bundledPackJson } from './bundled';
import { BUNDLED_NAMES, isBundledName, type BundledName } from './bundledNames';

function load(name: BundledName): QuestionPack {
  const result = validatePack(bundledPackJson(name));
  if (!result.ok) throw new Error(`${name}: ${result.errors.map((e) => e.message).join(' | ')}`);
  return result.pack;
}

const count = (questions: readonly Question[], type: QuestionType): Question[] => questions.filter((q) => q.type === type);

/** The items of an order question in their correct order. */
function inOrder(question: Question | undefined): string[] {
  if (question?.type !== 'order') throw new Error('not an order question');
  return question.correctOrder.map((index) => question.items[index] ?? '?');
}

const byId = (pack: QuestionPack, id: string): Question | undefined => pack.questions.find((q) => q.id === id);

describe('bundled pack registry', () => {
  it('lists three packs and recognises only their names', () => {
    expect([...BUNDLED_NAMES]).toEqual(['showcase-fractions', 'solar-system', 'ancient-egypt']);
    for (const name of BUNDLED_NAMES) expect(isBundledName(name)).toBe(true);
    for (const other of ['', 'fractions', 'Solar-System', 'abcDEF1234', '__proto__', 'constructor', 'toString']) {
      expect(isBundledName(other), other).toBe(false);
    }
  });

  it('gives every bundled pack the id that is its name, and passes validatePack', () => {
    for (const name of BUNDLED_NAMES) expect(load(name).id).toBe(name);
  });

  it('never uses a name that a saved pack id could have (ids have no hyphen, names do)', () => {
    for (const name of BUNDLED_NAMES) expect(name).toMatch(/-/);
  });
});

describe.each(['solar-system', 'ancient-egypt'] as const)('new bundled pack %s', (name) => {
  const pack = load(name);
  const qs = pack.questions;

  it('has 12 questions with all four question types and at least 2 difficulty levels', () => {
    expect(qs).toHaveLength(12);
    for (const type of ['multipleChoice', 'numeric', 'order', 'match'] as const) {
      expect(count(qs, type).length, type).toBeGreaterThan(0);
    }
    expect(new Set(qs.map((q) => q.difficulty)).size).toBeGreaterThanOrEqual(2);
  });

  it('can fill every zone: easy multiple choice for Zone 1, plus a numeric, an order and a match puzzle', () => {
    const mc = count(qs, 'multipleChoice');
    expect(mc.length).toBeGreaterThanOrEqual(6);
    expect(mc.filter((q) => q.difficulty === 1).length).toBeGreaterThanOrEqual(3);
  });

  it('has a kind explanation on every question and a reason for every wrong multiple choice option', () => {
    for (const q of qs) {
      expect(q.explanation.length, q.id).toBeGreaterThan(20);
      if (q.type !== 'multipleChoice') continue;
      const wrong = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
      expect(Object.keys(q.distractorReasons).sort(), q.id).toEqual(wrong.map(String).sort());
    }
  });

  it('cites at least one real source from NASA or OpenStax, with a title, an https link and a license', () => {
    expect(pack.sources.length).toBeGreaterThan(0);
    for (const source of pack.sources) {
      const url = new URL(source.url);
      expect(url.protocol).toBe('https:');
      expect(['science.nasa.gov', 'openstax.org']).toContain(url.hostname);
      expect(source.title.length).toBeGreaterThan(5);
      expect(source.license.length).toBeGreaterThan(2);
    }
  });

  it('covers several skills so the report has something to say', () => {
    expect(new Set(qs.map((q) => q.skillTag)).size).toBeGreaterThanOrEqual(4);
  });
});

describe('fact spot checks (answers match the cited sources and the arithmetic)', () => {
  const solar = load('solar-system');
  const egypt = load('ancient-egypt');

  it('solar system: planet order and size order', () => {
    expect(inOrder(byId(solar, 'ss-10'))).toEqual(['Mercury', 'Venus', 'Earth', 'Mars']);
    expect(inOrder(byId(solar, 'ss-11'))).toEqual(['Mercury', 'Mars', 'Earth', 'Jupiter']);
  });

  it('solar system: single answer facts', () => {
    const answer = (id: string): string => {
      const q = byId(solar, id);
      if (q?.type !== 'multipleChoice') throw new Error(id);
      return q.options[q.correctIndex] ?? '';
    };
    expect(answer('ss-01')).toBe('The Sun');
    expect(answer('ss-02')).toBe('8');
    expect(answer('ss-03')).toBe('Mercury');
    expect(answer('ss-04')).toBe('Mars');
    expect(answer('ss-05')).toBe('Jupiter');
    expect(answer('ss-06')).toBe('Mercury, Venus, Earth and Mars');
    expect(answer('ss-07')).toBe('Its thick atmosphere traps heat');
  });

  it('solar system: numeric answers', () => {
    expect(byId(solar, 'ss-08')).toMatchObject({ type: 'numeric', answer: 365 });
    const jupiter = byId(solar, 'ss-09');
    expect(jupiter).toMatchObject({ type: 'numeric' });
    expect(jupiter?.type === 'numeric' ? Number(jupiter.answer) : NaN).toBeCloseTo(5.2 - 1, 10);
  });

  it('ancient egypt: numeric answers follow from the numbers in the question', () => {
    expect(byId(egypt, 'eg-08')).toMatchObject({ type: 'numeric', answer: 756 * 4 });
    expect(byId(egypt, 'eg-09')).toMatchObject({ type: 'numeric', answer: 2613 - 2181 });
  });

  it('ancient egypt: pyramid and period order', () => {
    expect(inOrder(byId(egypt, 'eg-10'))).toEqual(['Step Pyramid of Djoser', 'Red Pyramid of Snefru', 'Great Pyramid of Khufu']);
    expect(inOrder(byId(egypt, 'eg-11'))).toEqual(['Early Dynastic Period', 'Old Kingdom', 'Middle Kingdom', 'New Kingdom']);
  });

  it('ancient egypt: single answer facts', () => {
    const answer = (id: string): string => {
      const q = byId(egypt, id);
      if (q?.type !== 'multipleChoice') throw new Error(id);
      return q.options[q.correctIndex] ?? '';
    };
    expect(answer('eg-01')).toBe('The Nile');
    expect(answer('eg-02')).toBe('Pharaoh');
    expect(answer('eg-03')).toBe('Tombs for pharaohs');
    expect(answer('eg-04')).toBe('Hieroglyphics');
    expect(answer('eg-05')).toBe('In the north, where the Nile meets the sea');
    expect(answer('eg-06')).toBe('It left rich soil for farming');
    expect(answer('eg-07')).toBe('Workers who were not enslaved lived in nearby towns');
  });
});
