import { describe, expect, it } from 'vitest';
import { difficultyLabel, difficultySummary, difficultyWord, numericAnswerText, typeLabel } from './cardLabels';

describe('card labels', () => {
  it('names the four question types', () => {
    expect(typeLabel('multipleChoice')).toBe('Multiple choice');
    expect(typeLabel('numeric')).toBe('Number answer');
    expect(typeLabel('order')).toBe('Put in order');
    expect(typeLabel('match')).toBe('Match pairs');
  });

  it('turns difficulty 1 to 5 into Easy, Medium and Hard', () => {
    expect([1, 2, 3, 4, 5].map(difficultyWord)).toEqual(['Easy', 'Easy', 'Medium', 'Hard', 'Hard']);
    expect(difficultyLabel({ difficulty: 3 })).toBe('Medium (3)');
  });

  it('sums up the spread and leaves out empty levels', () => {
    expect(difficultySummary({ questions: [{ difficulty: 1 }, { difficulty: 2 }, { difficulty: 3 }, { difficulty: 5 }] } as never)).toBe('2 easy, 1 medium, 1 hard');
    expect(difficultySummary({ questions: [{ difficulty: 1 }, { difficulty: 3 }] } as never)).toBe('1 easy, 1 medium');
  });

  it('writes a numeric answer with its tolerance only when there is one', () => {
    expect(numericAnswerText({ answer: '3/4', tolerance: 0 })).toBe('3/4');
    expect(numericAnswerText({ answer: 15, tolerance: 0.5 })).toBe('15 (give or take 0.5)');
  });
});
