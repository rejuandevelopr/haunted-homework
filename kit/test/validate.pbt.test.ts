import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import fractionsJson from './fixtures/fractions-grade5.json';
import { validatePack } from '../src/validate/validatePack';

const RUNS = { numRuns: 300 };

/** Check that a result has one of the two allowed shapes. */
function expectWellFormed(result: ReturnType<typeof validatePack>): void {
  if (result.ok) {
    expect(typeof result.pack.id).toBe('string');
  } else {
    expect(result.errors.length).toBeGreaterThan(0);
    for (const e of result.errors) {
      expect(typeof e.message).toBe('string');
      expect(e.message.length).toBeGreaterThan(0);
      expect(typeof e.code).toBe('string');
      expect(typeof e.path).toBe('string');
    }
  }
}

/** Replace one field of one fixture question, or one top level field, with arbitrary JSON. */
const mutatedFixture = fc
  .tuple(
    fc.nat({ max: 20 }),
    fc.constantFrom(
      'id',
      'type',
      'difficulty',
      'skillTag',
      'prompt',
      'explanation',
      'options',
      'correctIndex',
      'distractorReasons',
      'answer',
      'tolerance',
      'items',
      'correctOrder',
      'pairs',
    ),
    fc.jsonValue(),
    fc.boolean(),
  )
  .map(([index, field, value, topLevel]) => {
    const pack = structuredClone(fractionsJson) as Record<string, any>;
    if (topLevel) {
      pack[field] = value;
    } else {
      const q = pack.questions[index % pack.questions.length];
      q[field] = value;
    }
    return pack;
  });

describe('validatePack properties', () => {
  /**
   * Property: validatePack never throws and always returns ok or errors, for arbitrary JSON.
   * **Validates: Requirements 2**
   */
  it('never throws on arbitrary JSON', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (input) => {
        expectWellFormed(validatePack(input));
      }),
      RUNS,
    );
  });

  /**
   * Property: validatePack never throws on any value, not only JSON.
   * **Validates: Requirements 2**
   */
  it('never throws on arbitrary values', () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        expectWellFormed(validatePack(input));
      }),
      RUNS,
    );
  });

  /**
   * Property: a real pack with one field replaced by arbitrary JSON still gives a well formed result,
   * so the content rules (not only the schema check) are exercised on odd data.
   * **Validates: Requirements 2**
   */
  it('never throws on a valid pack with one field corrupted', () => {
    fc.assert(
      fc.property(mutatedFixture, (pack) => {
        expectWellFormed(validatePack(pack));
      }),
      RUNS,
    );
  });
});
