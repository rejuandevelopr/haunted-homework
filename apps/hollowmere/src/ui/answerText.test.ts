import { checkAnswer, validatePack, type Question } from '@hlk/kit';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import { buildCardContent, CARD_HEADING, correctAnswerText, RIGHT_ANSWER_PREFIX } from './answerText';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const questions = validated.pack.questions;

function firstOfType(type: Question['type']): Question {
  const found = questions.find((q) => q.type === type);
  if (found === undefined) throw new Error('the showcase pack has no ' + type + ' question');
  return found;
}

describe('correctAnswerText', () => {
  it('names the correct option of a multiple choice question', () => {
    const q = firstOfType('multipleChoice');
    if (q.type !== 'multipleChoice') throw new Error('type');
    expect(correctAnswerText(q)).toBe(q.options[q.correctIndex]);
  });

  it('gives the numeric answer as the pack writes it', () => {
    const base = { id: 'n', difficulty: 1, skillTag: 's', prompt: 'p', explanation: 'e' };
    expect(correctAnswerText({ ...base, type: 'numeric', answer: '3/4', tolerance: 0 })).toBe('3/4');
    expect(correctAnswerText({ ...base, type: 'numeric', answer: 0.75, tolerance: 0 })).toBe('0.75');
  });

  it('lists the items of an order question in the right order', () => {
    const q: Question = {
      id: 'o',
      difficulty: 1,
      skillTag: 's',
      prompt: 'p',
      explanation: 'e',
      type: 'order',
      items: ['3/4', '1/4', '1/2'],
      correctOrder: [1, 2, 0],
    };
    expect(correctAnswerText(q)).toBe('1/4, then 1/2, then 3/4');
  });

  it('keeps a repeated item text in every place it belongs (the kit checks order by index)', () => {
    const q: Question = {
      id: 'o',
      difficulty: 1,
      skillTag: 's',
      prompt: 'p',
      explanation: 'e',
      type: 'order',
      items: ['1/2', '1/4', '1/2'],
      correctOrder: [1, 0, 2],
    };
    expect(correctAnswerText(q)).toBe('1/4, then 1/2, then 1/2');
  });

  it('lists every pair of a match question', () => {
    const q: Question = {
      id: 'm',
      difficulty: 1,
      skillTag: 's',
      prompt: 'p',
      explanation: 'e',
      type: 'match',
      pairs: [
        { left: '1/2', right: '0.5' },
        { left: '1/4', right: '0.25' },
      ],
    };
    expect(correctAnswerText(q)).toBe('1/2 goes with 0.5; 1/4 goes with 0.25');
  });

  it('has a non empty text for every showcase question', () => {
    for (const q of questions) expect(correctAnswerText(q).length).toBeGreaterThan(0);
  });
});

describe('buildCardContent', () => {
  it('shows the distractor reason and the explanation, then the right answer', () => {
    const q = firstOfType('multipleChoice');
    if (q.type !== 'multipleChoice') throw new Error('type');
    const wrong = q.options.findIndex((_, i) => i !== q.correctIndex);
    const result = checkAnswer(q, wrong);
    const content = buildCardContent(q, result.feedback);
    expect(content.heading).toBe(CARD_HEADING);
    expect(content.feedback).toBe(result.feedback);
    expect(content.rightAnswer).toBe(RIGHT_ANSWER_PREFIX + q.options[q.correctIndex]);
    // The showcase pack gives every distractor a reason, so the explanation is a separate line.
    expect(content.explanation).toBe(q.explanation);
  });

  it('shows the explanation once when the kit feedback already is the explanation', () => {
    const q = firstOfType('numeric');
    const result = checkAnswer(q, '99/100');
    expect(result.correct).toBe(false);
    expect(result.feedback).toBe(q.explanation);
    const content = buildCardContent(q, result.feedback);
    expect(content.explanation).toBeNull();
  });

  it('covers the order, match and numeric puzzles (requirement 8.10)', () => {
    for (const type of ['order', 'match', 'numeric'] as const) {
      const q = firstOfType(type);
      const content = buildCardContent(q, checkAnswer(q, type === 'numeric' ? '999' : type === 'order' ? [] : {}).feedback);
      expect(content.rightAnswer).toBe(RIGHT_ANSWER_PREFIX + correctAnswerText(q));
    }
  });
});

describe('ExplanationCard source', () => {
  it('sets every text with textContent and never parses markup', () => {
    const source = readFileSync(new URL('./ExplanationCard.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML/);
    expect(source).toContain('textContent');
  });
});
