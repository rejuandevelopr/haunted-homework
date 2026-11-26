import { seedToState } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { SPIRIT_CATEGORIES, SPIRIT_LINES, pickSpiritLine } from './lines';

describe('Lantern Spirit lines', () => {
  it('has at least 4 different lines for every kind', () => {
    for (const category of SPIRIT_CATEGORIES) {
      const lines = SPIRIT_LINES[category];
      expect(lines.length).toBeGreaterThanOrEqual(4);
      expect(new Set(lines).size).toBe(lines.length);
    }
  });

  it('stays soft: no radio jokes, no roasts, nothing scary', () => {
    const all = SPIRIT_CATEGORIES.flatMap((category) => SPIRIT_LINES[category]).join(' ');
    expect(all).not.toMatch(/radio|antenna|mortimer|dial|roast|dead|die\b|blood|scary|haunt/i);
  });

  it('picks the same line for the same state and moves the state on', () => {
    const state = seedToState(42);
    const a = pickSpiritLine('right', state);
    const b = pickSpiritLine('right', state);
    expect(a).toEqual(b);
    expect(SPIRIT_LINES.right).toContain(a.line);
    expect(a.state).not.toBe(state);
  });
});
