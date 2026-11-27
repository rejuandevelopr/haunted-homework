import { bundledPackJson, validatePack, type Question } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { MAX_SPEECH_CHARS, buildSpeech, rightAnswerText } from './ttsText';

const checked = validatePack(bundledPackJson('showcase-fractions'));
if (!checked.ok) throw new Error('bundled pack is invalid');
const questions = checked.pack.questions;

const choice = questions.find((q) => q.type === 'multipleChoice');
if (choice?.type !== 'multipleChoice') throw new Error('no multiple choice question in the pack');

const base = { id: 'x', difficulty: 1, skillTag: 'skill', explanation: 'Because.' } as const;
const numeric: Question = { ...base, type: 'numeric', prompt: 'What is 1/2 + 1/4?', answer: '3/4', tolerance: 0 };
const order: Question = { ...base, type: 'order', prompt: 'Put them in order.', items: ['c', 'a', 'b'], correctOrder: [1, 2, 0] };
const match: Question = {
  ...base,
  type: 'match',
  prompt: 'Match them.',
  pairs: [
    { left: '1/2', right: '0.5' },
    { left: '1/4', right: '0.25' },
  ],
};

describe('buildSpeech', () => {
  it('opens a question with First, Next or Final, then the question text, as one sentence', () => {
    expect(buildSpeech(choice, 'question', 'first')).toBe(`First question. ${choice.prompt}`);
    expect(buildSpeech(choice, 'question', 'next')).toBe(`Next question. ${choice.prompt}`);
    expect(buildSpeech(choice, 'question', 'final')).toBe(`Final question. ${choice.prompt}`);
  });

  it('uses the Next intro when no position is given', () => {
    expect(buildSpeech(choice, 'question')).toBe(`Next question. ${choice.prompt}`);
  });

  it('says "That\'s right!" after a right answer, whatever the question', () => {
    for (const question of [choice, numeric, order, match]) expect(buildSpeech(question, 'correct', 'final')).toBe("That's right!");
  });

  it('names the right option after a wrong multiple choice answer', () => {
    const answer = choice.options[choice.correctIndex];
    expect(buildSpeech(choice, 'wrong')).toBe(`Not quite. The right answer is ${answer}.`);
  });

  it('names the right answer of the other question types', () => {
    expect(buildSpeech(numeric, 'wrong')).toBe('Not quite. The right answer is 3/4.');
    expect(buildSpeech(order, 'wrong')).toBe('Not quite. The right answer is a, then b, then c.');
    expect(buildSpeech(match, 'wrong')).toBe('Not quite. The right answer is 1/2 goes with 0.5; 1/4 goes with 0.25.');
    expect(rightAnswerText({ ...numeric, answer: 0.75 })).toBe('0.75');
  });

  it('does not double the full stop when the answer already ends with one', () => {
    const question: Question = { ...choice, options: ['Yes.', 'No', 'Maybe'], correctIndex: 0, distractorReasons: { '1': 'x', '2': 'y' } };
    expect(buildSpeech(question, 'wrong')).toBe('Not quite. The right answer is Yes.');
  });

  it('gives nothing for a line that is too long to read aloud', () => {
    const long: Question = { ...order, items: ['x'.repeat(MAX_SPEECH_CHARS), 'y'], correctOrder: [0, 1] };
    expect(buildSpeech(long, 'wrong')).toBeNull();
  });
});
