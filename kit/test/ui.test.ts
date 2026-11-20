import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { findUnsafeWords } from '../src/validate/contentFilter';
import { seedToState } from '../src/engine/rng';
import {
  NARRATOR_CATEGORIES,
  NARRATOR_LINES,
  pickLine,
  wrongAnswerLines,
} from '../src/ui/narrator';
import {
  ANSWER_MARKERS,
  HEALTH_LABELS,
  MAX_WAX,
  PALETTE,
  PALETTE_NAMES,
  TIME_OF_DAY_COLORS,
  TIME_OF_DAY_KEYS,
  answerMarker,
  healthLabel,
} from '../src/ui/tokens';

const HEX = /^#[0-9A-F]{6}$/;

describe('palette tokens', () => {
  it('has the 12 palette tokens with the art-style.md values', () => {
    expect(PALETTE_NAMES).toHaveLength(12);
    expect(PALETTE['ink-night']).toBe('#0B1424');
    expect(PALETTE.pumpkin).toBe('#F28C28');
    expect(PALETTE.slime).toBe('#8BD448');
    expect(PALETTE['blood-candy']).toBe('#D9344A');
    expect(PALETTE.ink).toBe('#0E0F14');
  });

  it('uses uppercase #RRGGBB for every color', () => {
    for (const hex of [...Object.values(PALETTE), ...Object.values(TIME_OF_DAY_COLORS)]) {
      expect(hex).toMatch(HEX);
    }
  });

  it('has the four time of day colors', () => {
    expect(TIME_OF_DAY_COLORS).toEqual({
      'dawn-sky': '#3A6EA5',
      'dawn-horizon': '#F2A65A',
      sun: '#FFE3A3',
      'day-sky': '#7FB8E6',
    });
  });

  it('keys the time of day table at 0, 0.6 and 1', () => {
    expect(TIME_OF_DAY_KEYS.map((key) => key.timeOfDay)).toEqual([0, 0.6, 1]);
    for (const key of TIME_OF_DAY_KEYS) {
      for (const name of [key.skyTop, key.horizon, key.fog, key.keyLight]) {
        expect(name in PALETTE || name in TIME_OF_DAY_COLORS).toBe(true);
      }
    }
  });
});

describe('answer markers', () => {
  it('has circle, square, triangle and diamond', () => {
    expect(ANSWER_MARKERS).toEqual(['circle', 'square', 'triangle', 'diamond']);
  });

  it('maps option index to a marker and wraps', () => {
    expect(answerMarker(0)).toBe('circle');
    expect(answerMarker(3)).toBe('diamond');
    expect(answerMarker(4)).toBe('circle');
    expect(answerMarker(-1)).toBe('diamond');
    expect(answerMarker(Number.NaN)).toBe('circle');
  });
});

describe('healthLabel', () => {
  it('uses the candle themed labels at the thresholds', () => {
    expect(healthLabel(MAX_WAX)).toBe('BURNING BRIGHT');
    expect(healthLabel(80)).toBe('BURNING BRIGHT');
    expect(healthLabel(79)).toBe('STEADY FLAME');
    expect(healthLabel(50)).toBe('STEADY FLAME');
    expect(healthLabel(49)).toBe('FLICKERING');
    expect(healthLabel(20)).toBe('FLICKERING');
    expect(healthLabel(19)).toBe('ONE LAST SPARK');
    expect(healthLabel(0)).toBe('ONE LAST SPARK');
  });

  it('clamps out of range and invalid values', () => {
    expect(healthLabel(500)).toBe('BURNING BRIGHT');
    expect(healthLabel(-5)).toBe('ONE LAST SPARK');
    expect(healthLabel(Number.NaN)).toBe('ONE LAST SPARK');
  });

  it('lists labels from healthiest to weakest ending at 0 wax', () => {
    const mins = HEALTH_LABELS.map((entry) => entry.minWax);
    expect(mins).toEqual([...mins].sort((a, b) => b - a));
    expect(mins[mins.length - 1]).toBe(0);
  });
});

describe('narrator line sets', () => {
  it('has the seven required sets, each with at least 6 distinct lines', () => {
    expect([...NARRATOR_CATEGORIES]).toEqual([
      'correct',
      'wrong',
      'streak',
      'comeback',
      'boss',
      'finish',
      'candleOut',
    ]);
    for (const category of NARRATOR_CATEGORIES) {
      const lines = NARRATOR_LINES[category];
      expect(lines.length).toBeGreaterThanOrEqual(6);
      expect(new Set(lines).size).toBe(lines.length);
    }
  });

  it('passes the kit content filter and stays short enough to subtitle', () => {
    for (const category of NARRATOR_CATEGORIES) {
      for (const line of NARRATOR_LINES[category]) {
        expect(findUnsafeWords(line)).toEqual([]);
        expect(line.trim()).toBe(line);
        expect(line.length).toBeGreaterThan(0);
        expect(line.length).toBeLessThanOrEqual(160);
      }
    }
  });

  it('candleOut has at least 6 kind lines with no failure words', () => {
    const lines = NARRATOR_LINES.candleOut;
    expect(lines.length).toBeGreaterThanOrEqual(6);
    const banned = /\b(die|dead|death|game over|fail|lose|lost|kill)\b/i;
    for (const line of lines) {
      expect(findUnsafeWords(line)).toEqual([]);
      expect(line).not.toMatch(banned);
    }
  });

  it('no correct line mentions a street lamp and no boss line mentions a step', () => {
    for (const line of NARRATOR_LINES.correct) expect(line).not.toMatch(/street\s*lamp/i);
    for (const line of NARRATOR_LINES.boss) expect(line).not.toMatch(/\bsteps?\b/i);
  });
});

describe('pickLine', () => {
  it('is reproducible for the same state', () => {
    const state = seedToState(42);
    expect(pickLine('correct', state)).toEqual(pickLine('correct', state));
  });

  it('advances the generator state', () => {
    const state = seedToState(7);
    expect(pickLine('streak', state).state).not.toBe(state);
  });

  it('eventually picks every line in a set', () => {
    let state = seedToState(1);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const picked = pickLine('boss', state);
      seen.add(picked.line);
      state = picked.state;
    }
    expect(seen.size).toBe(NARRATOR_LINES.boss.length);
  });
});

describe('wrongAnswerLines', () => {
  it('puts a wrong roast first and the explanation last', () => {
    const result = wrongAnswerLines('Multiply top and bottom by 2.', seedToState(3));
    expect(NARRATOR_LINES.wrong).toContain(result.roast);
    expect(result.sequence).toEqual([result.roast, 'Multiply top and bottom by 2.']);
    expect(result.distractorReason).toBeUndefined();
  });

  it('puts the distractor reason between roast and explanation', () => {
    const result = wrongAnswerLines('Explain.', seedToState(3), '  You added the denominators.  ');
    expect(result.distractorReason).toBe('You added the denominators.');
    expect(result.sequence).toEqual([result.roast, 'You added the denominators.', 'Explain.']);
  });

  it('ignores a blank distractor reason', () => {
    const result = wrongAnswerLines('Explain.', seedToState(3), '   ');
    expect(result.sequence).toHaveLength(2);
  });
});

describe('wrongAnswerLines properties', () => {
  /** **Validates: Requirements 6** */
  it('always ends with the explanation, after a wrong roast', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.string({ minLength: 1 }),
        fc.option(fc.string({ minLength: 1 }), { nil: undefined }),
        (seed, explanation, reason) => {
          const result = wrongAnswerLines(explanation, seedToState(seed), reason);
          expect(result.sequence[0]).toBe(result.roast);
          expect(NARRATOR_LINES.wrong).toContain(result.roast);
          expect(result.sequence[result.sequence.length - 1]).toBe(explanation);
        },
      ),
      { numRuns: 200 },
    );
  });

  /** **Validates: Requirements 6** */
  it('pickLine always returns a line from the requested set', () => {
    fc.assert(
      fc.property(fc.integer(), fc.constantFrom(...NARRATOR_CATEGORIES), (seed, category) => {
        const picked = pickLine(category, seedToState(seed));
        expect(NARRATOR_LINES[category]).toContain(picked.line);
      }),
      { numRuns: 200 },
    );
  });
});
