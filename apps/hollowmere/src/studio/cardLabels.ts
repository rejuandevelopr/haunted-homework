// Pure: the words the question cards use for a question's type and difficulty.
import type { Question, QuestionPack, QuestionType } from '@hlk/kit';

const TYPE_LABELS: Readonly<Record<QuestionType, string>> = {
  multipleChoice: 'Multiple choice',
  numeric: 'Number answer',
  order: 'Put in order',
  match: 'Match pairs',
};

/** @param type A question type. */
export function typeLabel(type: QuestionType): string {
  return TYPE_LABELS[type];
}

/** The word for a difficulty from 1 to 5: Easy (1, 2), Medium (3), Hard (4, 5). */
export function difficultyWord(difficulty: number): 'Easy' | 'Medium' | 'Hard' {
  if (difficulty <= 2) return 'Easy';
  if (difficulty === 3) return 'Medium';
  return 'Hard';
}

/** @param question Any question. Gives for example "Medium (3)". */
export function difficultyLabel(question: Pick<Question, 'difficulty'>): string {
  return `${difficultyWord(question.difficulty)} (${question.difficulty})`;
}

/**
 * How many questions are Easy, Medium and Hard, as one line for the summary, for example "5 easy, 4 medium, 3 hard".
 * Levels with no question are left out.
 *
 * @param pack The lesson.
 */
export function difficultySummary(pack: Pick<QuestionPack, 'questions'>): string {
  const counts = { Easy: 0, Medium: 0, Hard: 0 };
  for (const question of pack.questions) counts[difficultyWord(question.difficulty)] += 1;
  return (['Easy', 'Medium', 'Hard'] as const)
    .filter((word) => counts[word] > 0)
    .map((word) => `${counts[word]} ${word.toLowerCase()}`)
    .join(', ');
}

/** The correct answer of a numeric question as text, with its tolerance when it has one. */
export function numericAnswerText(question: { answer: number | string; tolerance: number }): string {
  const answer = String(question.answer);
  return question.tolerance > 0 ? `${answer} (give or take ${question.tolerance})` : answer;
}
