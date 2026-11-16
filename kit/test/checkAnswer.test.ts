import { describe, expect, it } from 'vitest';
import { checkAnswer } from '../src/engine/checkAnswer';
import type { MatchQuestion, MultipleChoiceQuestion, NumericQuestion, OrderQuestion } from '../src/schema/pack';

const base = { difficulty: 1, skillTag: 'skill', prompt: 'Prompt?', explanation: 'Because.' };

const mc: MultipleChoiceQuestion = {
  ...base,
  id: 'mc',
  type: 'multipleChoice',
  options: ['1/2', '1/3', '2/3'],
  correctIndex: 1,
  distractorReasons: { '0': 'Half is bigger.', '2': 'Two thirds is bigger.' },
};

const numeric = (answer: number | string, tolerance = 0): NumericQuestion => ({
  ...base,
  id: 'num',
  type: 'numeric',
  answer,
  tolerance,
});

const order: OrderQuestion = {
  ...base,
  id: 'ord',
  type: 'order',
  items: ['c', 'a', 'b'],
  correctOrder: [1, 2, 0],
};

const match: MatchQuestion = {
  ...base,
  id: 'mat',
  type: 'match',
  pairs: [
    { left: '1/2', right: '0.5' },
    { left: '1/4', right: '0.25' },
  ],
};

describe('checkAnswer multipleChoice', () => {
  it('accepts the correct index', () => {
    expect(checkAnswer(mc, 1)).toEqual({ correct: true, feedback: 'Because.' });
  });

  it('uses the distractor reason of the chosen wrong option', () => {
    expect(checkAnswer(mc, 0)).toEqual({ correct: false, feedback: 'Half is bigger.' });
    expect(checkAnswer(mc, 2).feedback).toBe('Two thirds is bigger.');
  });

  it('falls back to the explanation when there is no reason or the index is out of range', () => {
    const noReasons = { ...mc, distractorReasons: {} };
    expect(checkAnswer(noReasons, 0)).toEqual({ correct: false, feedback: 'Because.' });
    expect(checkAnswer(mc, 9)).toEqual({ correct: false, feedback: 'Because.' });
    expect(checkAnswer(mc, -1).correct).toBe(false);
  });

  it('marks a response of the wrong shape wrong', () => {
    expect(checkAnswer(mc, '1').correct).toBe(false);
    expect(checkAnswer(mc, 1.5).correct).toBe(false);
  });
});

describe('checkAnswer numeric', () => {
  it('accepts equivalent forms of one half', () => {
    for (const form of ['1/2', '2/4', '0.5', '.5', '0 1/2', ' 3/6 ', 0.5]) {
      expect(checkAnswer(numeric('1/2'), form).correct, String(form)).toBe(true);
    }
  });

  it('accepts mixed numbers and a numeric answer given as text or number', () => {
    expect(checkAnswer(numeric('1 1/2'), '3/2').correct).toBe(true);
    expect(checkAnswer(numeric(1.5), '1 2/4').correct).toBe(true);
    expect(checkAnswer(numeric(12), 12).correct).toBe(true);
  });

  it('rejects wrong or unparseable answers with the explanation', () => {
    expect(checkAnswer(numeric('1/2'), '1/3')).toEqual({ correct: false, feedback: 'Because.' });
    expect(checkAnswer(numeric('1/2'), 'half').correct).toBe(false);
    expect(checkAnswer(numeric('1/2'), '1/0').correct).toBe(false);
    expect(checkAnswer(numeric('1/2'), Number.NaN).correct).toBe(false);
  });

  it('honors tolerance, including the exact edge', () => {
    const q = numeric(3.14, 0.01);
    expect(checkAnswer(q, 3.15).correct).toBe(true);
    expect(checkAnswer(q, 3.13).correct).toBe(true);
    expect(checkAnswer(q, 3.16).correct).toBe(false);
  });

  it('is exact when tolerance is zero', () => {
    expect(checkAnswer(numeric(3.14), 3.1400001).correct).toBe(false);
  });
});

describe('checkAnswer order', () => {
  it('accepts the sequence given by correctOrder', () => {
    expect(checkAnswer(order, [1, 2, 0]).correct).toBe(true);
  });

  it('rejects other sequences, short sequences and wrong shapes', () => {
    expect(checkAnswer(order, [0, 1, 2])).toEqual({ correct: false, feedback: 'Because.' });
    expect(checkAnswer(order, [1, 2]).correct).toBe(false);
    expect(checkAnswer(order, [1, 2, 0, 0]).correct).toBe(false);
    expect(checkAnswer(order, 'abc').correct).toBe(false);
  });
});

describe('checkAnswer match', () => {
  it('accepts every left matched to its right, in any key order', () => {
    expect(checkAnswer(match, { '1/4': '0.25', '1/2': '0.5' }).correct).toBe(true);
  });

  it('rejects swapped, missing and extra pairs', () => {
    expect(checkAnswer(match, { '1/2': '0.25', '1/4': '0.5' }).correct).toBe(false);
    expect(checkAnswer(match, { '1/2': '0.5' }).correct).toBe(false);
    expect(checkAnswer(match, { '1/2': '0.5', '1/4': '0.25', '3/4': '0.75' }).correct).toBe(false);
  });

  it('rejects wrong shapes', () => {
    expect(checkAnswer(match, [0, 1]).correct).toBe(false);
    expect(checkAnswer(match, 3).correct).toBe(false);
  });
});
