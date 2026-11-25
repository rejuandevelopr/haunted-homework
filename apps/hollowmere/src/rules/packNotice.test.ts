import { describe, expect, it } from 'vitest';
import { packFailureNotice, type PackFailureReason } from './packNotice';

const REASONS: PackFailureReason[] = ['network', 'notFound', 'tooLarge', 'notJson', 'badId', 'invalid'];

describe('packFailureNotice', () => {
  it('gives a short friendly line for every reason, and points at the picker', () => {
    for (const reason of REASONS) {
      const text = packFailureNotice(reason);
      expect(text.length, reason).toBeGreaterThan(20);
      expect(text.length, reason).toBeLessThan(160);
      expect(text, reason).toMatch(/lesson/i);
    }
  });

  it('never shows technical words', () => {
    for (const reason of REASONS) {
      expect(packFailureNotice(reason), reason).not.toMatch(/json|http|404|500|api|validat|error|schema|fetch/i);
    }
  });

  it('tells the player apart: a missing lesson, a network problem and an unreadable lesson', () => {
    expect(new Set(REASONS.map(packFailureNotice)).size).toBe(3);
  });
});
