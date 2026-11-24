// Pure: the words of the explanation card (design 5.3, requirements 8.3 and 8.10). No DOM, no three.js.
// The card teaches: the kit feedback for the wrong response, the question explanation (once), and the
// right answer in words, for every question type. Everything here returns plain strings; the card sets
// them with `textContent`.
import type { Question } from '@hlk/kit';

/** The heading of the card. The narrator roast (Mortimer) goes to the subtitle bar and never replaces the teaching on the card. */
export const CARD_HEADING = 'Not quite!';
/** Starts the line that names the right answer. */
export const RIGHT_ANSWER_PREFIX = 'Right answer: ';
/** Shown once the dismiss lock is over (requirement 8.6). */
export const CARD_CONTINUE_PROMPT = 'Press any key to continue';

/**
 * The text of the correct answer of a question, for the card (requirements 8.3 and 8.10):
 * - `multipleChoice`: the text of the correct option.
 * - `numeric`: the answer as the pack gives it (`"3/4"`, `0.75`).
 * - `order`: the items in the right order, "first, then second, then third".
 * - `match`: every pair, "left goes with right", separated by semicolons.
 */
export function correctAnswerText(question: Question): string {
  switch (question.type) {
    case 'multipleChoice':
      return question.options[question.correctIndex] ?? '';
    case 'numeric':
      return String(question.answer);
    case 'order':
      return question.correctOrder.map((itemIndex) => question.items[itemIndex] ?? '').join(', then ');
    case 'match':
      return question.pairs.map((pair) => pair.left + ' goes with ' + pair.right).join('; ');
  }
}

/** What the explanation card shows. */
export interface CardContent {
  readonly heading: string;
  /** The kit feedback for the response: the distractor reason when the kit gives one, else the explanation. */
  readonly feedback: string;
  /** The question explanation, or null when the feedback already is the explanation (so it shows once). */
  readonly explanation: string | null;
  /** "Right answer: ..." */
  readonly rightAnswer: string;
}

/**
 * Builds the card content for a wrong answer.
 *
 * @param question The question that was answered.
 * @param feedback `SessionLogEntry.feedback` of the wrong answer, from the kit.
 */
export function buildCardContent(question: Question, feedback: string): CardContent {
  return {
    heading: CARD_HEADING,
    feedback,
    // The kit gives the explanation itself as feedback for most wrong answers: show it only once.
    explanation: feedback === question.explanation ? null : question.explanation,
    rightAnswer: RIGHT_ANSWER_PREFIX + correctAnswerText(question),
  };
}
