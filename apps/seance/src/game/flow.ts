// Pure: the steps of one séance around the kit session. No DOM and no game rules of its own: answers are
// checked by `checkAnswer`, and score, streak, difficulty and the question order come from `createSession`
// and `next`. The views call these functions and draw the state.
import {
  PLAYABLE_TYPES,
  checkAnswer,
  createSession,
  next,
  seedToState,
  type AnswerResponse,
  type Question,
  type QuestionPack,
  type SessionState,
} from '@hlk/kit';
import { clampOptionCount, isBoardKey, moveSelection } from '../board/boardModel';
import { pickSpiritLine } from '../spirit/lines';

/** Most answers in one séance (3 rounds of 4 questions, game-design.md). */
export const MAX_ANSWERS = 12;

/**
 * Where the séance is.
 *
 * - `asking`: a question waits for an answer.
 * - `moving`: an option was picked and the planchette is gliding to it.
 * - `hint`: a wrong answer, the gentle hint line is shown.
 * - `card`: a wrong answer, the explanation card is shown.
 * - `right`: a right answer, the candles glow.
 * - `done`: every question was answered.
 */
export type Phase = 'asking' | 'moving' | 'hint' | 'card' | 'right' | 'done';

/** The answer just given. The session has already moved on to the next question. */
export interface Answered {
  readonly question: Question;
  readonly response: AnswerResponse;
  readonly correct: boolean;
  /** The question's explanation. Shown on the card. */
  readonly explanation: string;
  /** Why the chosen option was wrong, when the pack gives a reason for it. `null` otherwise. */
  readonly reason: string | null;
  /** The right answer in words. */
  readonly correctText: string;
  /** The Lantern Spirit's line for this answer: a kind line for a right answer, a gentle hint for a wrong one. */
  readonly line: string;
}

/** Everything the views need. Plain data. */
export interface FlowState {
  readonly session: SessionState;
  readonly phase: Phase;
  /** The option the planchette is on (multiple choice). */
  readonly selected: number;
  /** The last answer, for the hint, card and right phases. */
  readonly answered: Answered | null;
  /** A line for the current question when it is a comeback, or an empty string. */
  readonly lead: string;
  /** The spirit's welcome, shown on the title screen and before the first question. */
  readonly welcome: string;
  /** The spirit's goodbye, set when the séance is done. */
  readonly closing: string;
  /** How many `order` and `match` questions were left out of this séance. */
  readonly skipped: number;
  /** Generator state for the spirit's lines. */
  readonly lineState: number;
}

/** The right answer in words, for the explanation card. Only the two playable types have one. */
export function correctAnswerText(question: Question): string {
  if (question.type === 'multipleChoice') return question.options[question.correctIndex] ?? '';
  if (question.type === 'numeric') return String(question.answer);
  return '';
}

/**
 * Start a séance.
 *
 * @param pack A pack from `playablePack`.
 * @param seed Seed for the question order and the narrator lines.
 * @param skipped How many questions `playablePack` left out.
 */
export function start(pack: QuestionPack, seed: number, skipped: number): FlowState {
  const session = createSession(pack, { seed, maxQuestions: MAX_ANSWERS, types: PLAYABLE_TYPES });
  const welcome = pickSpiritLine('welcome', seedToState(seed + 1));
  return {
    session,
    phase: session.status === 'finished' ? 'done' : 'asking',
    selected: 0,
    answered: null,
    lead: '',
    welcome: welcome.line,
    closing: '',
    skipped,
    lineState: welcome.state,
  };
}

/** How many options the current question shows (0 for a numeric question). */
export function optionCount(state: FlowState): number {
  const question = state.session.current?.question;
  return question?.type === 'multipleChoice' ? clampOptionCount(question.options.length) : 0;
}

/** An arrow key moves the planchette to another option. Only while a multiple choice question waits. */
export function select(state: FlowState, key: string): FlowState {
  const count = optionCount(state);
  if (state.phase !== 'asking' || count === 0 || !isBoardKey(key)) return state;
  return { ...state, selected: moveSelection(state.selected, count, key) };
}

/** A click or Enter picks an option: the planchette starts gliding to it. The answer is sent by `submit`. */
export function choose(state: FlowState, index: number): FlowState {
  const count = optionCount(state);
  if (state.phase !== 'asking' || count === 0 || !Number.isInteger(index) || index < 0 || index >= count) return state;
  return { ...state, selected: index, phase: 'moving' };
}

/**
 * Send an answer to the kit. A multiple choice answer is the option index, a numeric answer is the typed text
 * (fractions allowed). A blank text is ignored. Works from `asking` (numeric) and `moving` (after `choose`).
 */
export function submit(state: FlowState, response: AnswerResponse): FlowState {
  const current = state.session.current;
  if ((state.phase !== 'asking' && state.phase !== 'moving') || current === null) return state;
  if (typeof response === 'string' && response.trim() === '') return state;

  const question = current.question;
  const result = checkAnswer(question, response);
  const picked = pickSpiritLine(result.correct ? 'right' : 'wrong', state.lineState);
  const session = next(state.session, { type: 'answer', response, types: PLAYABLE_TYPES });
  const reason = !result.correct && result.feedback !== question.explanation ? result.feedback : null;
  return {
    ...state,
    session,
    phase: result.correct ? 'right' : 'hint',
    selected: 0,
    lead: '',
    lineState: picked.state,
    answered: {
      question,
      response,
      correct: result.correct,
      explanation: question.explanation,
      reason,
      correctText: correctAnswerText(question),
      line: picked.line,
    },
  };
}

/** Go on: from the hint to the card, and from the card or a right answer to the next question or the end. */
export function advance(state: FlowState): FlowState {
  if (state.phase === 'hint') return { ...state, phase: 'card' };
  if (state.phase !== 'card' && state.phase !== 'right') return state;
  if (state.session.status === 'finished' || state.session.current === null) {
    const closing = pickSpiritLine('finish', state.lineState);
    return { ...state, phase: 'done', closing: closing.line, lineState: closing.state };
  }
  if (state.session.current.comeback) {
    const picked = pickSpiritLine('comeback', state.lineState);
    return { ...state, phase: 'asking', selected: 0, lead: picked.line, lineState: picked.state };
  }
  return { ...state, phase: 'asking', selected: 0, lead: '' };
}
