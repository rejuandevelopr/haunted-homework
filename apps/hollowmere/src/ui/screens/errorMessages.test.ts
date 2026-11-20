import { describe, expect, it } from 'vitest';
import { limitMessages, MAX_LISTED_MESSAGES } from './errorMessages';

describe('limitMessages', () => {
  it('keeps a short list as it is', () => {
    expect(limitMessages(['a', 'b'])).toEqual(['a', 'b']);
    const ten = Array.from({ length: MAX_LISTED_MESSAGES }, (_, i) => `m${i}`);
    expect(limitMessages(ten)).toEqual(ten);
  });

  it('shows the first 10 and then "and N more"', () => {
    const many = Array.from({ length: 13 }, (_, i) => `m${i}`);
    const shown = limitMessages(many);
    expect(shown).toHaveLength(11);
    expect(shown[9]).toBe('m9');
    expect(shown[10]).toBe('and 3 more');
  });
});
