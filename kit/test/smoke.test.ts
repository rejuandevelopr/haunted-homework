import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import fc from 'fast-check';
import { KIT_VERSION } from '../src/index';

describe('kit smoke', () => {
  it('exports the kit version', () => {
    expect(KIT_VERSION).toBe('0.0.0');
  });

  it('can use zod', () => {
    expect(z.string().safeParse('boo').success).toBe(true);
  });

  it('can use fast-check', () => {
    fc.assert(fc.property(fc.integer(), (n) => n + 0 === n), { numRuns: 200 });
  });
});
