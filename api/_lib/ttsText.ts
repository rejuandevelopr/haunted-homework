/**
 * The sentences Mortimer's voice speaks. The server builds every one of them from a question in a validated pack,
 * so /api/tts can only say our own lesson content. Pure: no network, no database.
 */
import type { Question } from '@hlk/kit';

/** What a voice request asks for. */
export const TTS_KINDS = ['question', 'correct', 'wrong'] as const;
export type TtsKind = (typeof TTS_KINDS)[number];

/** Where a question stands in the run. Only a `question` request carries it. */
export const TTS_POSITIONS = ['first', 'next', 'final'] as const;
export type TtsPosition = (typeof TTS_POSITIONS)[number];

/** Longest sentence sent to ElevenLabs, in characters. A prompt is at most 220, so only a very long answer reaches this. */
export const MAX_SPEECH_CHARS = 500;

/** The line after a right answer. */
export const CORRECT_LINE = "That's right!";

const INTRO: Readonly<Record<TtsPosition, string>> = {
  first: 'First question.',
  next: 'Next question.',
  final: 'Final question.',
};

/** Drops the closing punctuation of a text, so it can sit before a full stop without doubling it. */
function withoutEndPunctuation(text: string): string {
  return text.trim().replace(/[.!?:;,\s]+$/u, '');
}

/**
 * The right answer as words that can be read aloud.
 *
 * @param question A validated question.
 */
export function rightAnswerText(question: Question): string {
  switch (question.type) {
    case 'multipleChoice':
      return question.options[question.correctIndex] ?? '';
    case 'numeric':
      return String(question.answer);
    case 'order':
      return question.correctOrder.map((index) => question.items[index] ?? '').join(', then ');
    case 'match':
      return question.pairs.map((pair) => `${pair.left} goes with ${pair.right}`).join('; ');
  }
}

/**
 * Builds the sentence for one request.
 *
 * - `question`: "First question." (or "Next question." or "Final question.") and the question text, one clip.
 * - `correct`: "That's right!"
 * - `wrong`: "Not quite. The right answer is <right answer>."
 *
 * @param question A validated question from a pack.
 * @param kind What to say.
 * @param position The intro for a `question`. Ignored for the other kinds.
 * @returns The text, or null when it is empty or longer than `MAX_SPEECH_CHARS`.
 */
export function buildSpeech(question: Question, kind: TtsKind, position: TtsPosition = 'next'): string | null {
  let text: string;
  switch (kind) {
    case 'question':
      text = `${INTRO[position]} ${question.prompt.trim()}`;
      break;
    case 'correct':
      text = CORRECT_LINE;
      break;
    case 'wrong': {
      const answer = withoutEndPunctuation(rightAnswerText(question));
      text = answer === '' ? '' : `Not quite. The right answer is ${answer}.`;
      break;
    }
  }
  return text === '' || text.length > MAX_SPEECH_CHARS ? null : text;
}
