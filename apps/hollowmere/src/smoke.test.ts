import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { Vector3 } from 'three';

describe('project setup smoke test', () => {
  it('imports three and does vector math', () => {
    expect(new Vector3(1, 2, 3).length()).toBeCloseTo(Math.sqrt(14));
  });

  it('runs fast-check properties', () => {
    fc.assert(fc.property(fc.integer(), fc.integer(), (a, b) => a + b === b + a));
  });
});
