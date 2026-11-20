/**
 * Game session: a pure state machine.
 *
 * `createSession` builds the first state and picks the first question.
 * `next(state, event)` returns a new state and never changes the old one.
 * There is no hidden randomness: the random generator state lives inside the
 * session state and starts from `options.seed`, so the same seed and the same
 * answers always give the same session.
 *
 * Rules:
 * - Difficulty adapts through `difficulty.ts` (2 wrong in a row lower it, 3 right in a row raise it).
 * - A question is never asked a second time while other questions are still unasked.
 *   The one exception is a comeback: a question answered wrong comes back once, later.
 * - Points come from `scoring.ts`.
 * - Every answer is appended to `state.log`. The learning report is built from that log.
 *
 * - A caller may pass a type filter (`types`) when the session starts and with each
 *   answer. New questions of a wanted type are preferred. When none is left, any type is used.
 *   Comebacks are never filtered.
 *
 * The session ends when every question was asked and every comeback is done, or
 * when `maxQuestions` answers were given. With `repeatRounds` it never ends on its own:
 * a new round makes every question unasked again.
 */
import type { QuestionPack, Question, QuestionType } from '../schema/pack';
import { checkAnswer } from './checkAnswer';
import type { AnswerResponse } from './checkAnswer';
import { createDifficulty, updateDifficulty } from './difficulty';
import type { DifficultyState } from './difficulty';
import { nextRandom, randomInt, seedToState } from './rng';
import { addPoints, pointsForAnswer } from './scoring';

/** Difficulty used when `startDifficulty` is not given. */
export const DEFAULT_START_DIFFICULTY = 2;
/** Questions asked between a wrong answer and its comeback when `comebackGap` is not given. */
export const DEFAULT_COMEBACK_GAP = 2;

/** Settings for a new session. */
export interface SessionOptions {
  /** Seed for the random generator. The same seed gives the same question order. */
  readonly seed: number;
  /** First target difficulty, 1 to 5. Default {@link DEFAULT_START_DIFFICULTY}. */
  readonly startDifficulty?: number;
  /**
   * Stop after this many answers (a positive whole number). Without it the
   * session runs until every question and every comeback is done.
   */
  readonly maxQuestions?: number;
  /**
   * Questions asked between a wrong answer and its comeback (a whole number, 0 or more).
   * Default {@link DEFAULT_COMEBACK_GAP}. When no new questions are left, comebacks are asked at once.
   */
  readonly comebackGap?: number;
  /**
   * Question types to prefer for the first question. Undefined or empty means no preference.
   * When no unasked question of these types is left, any type is used.
   */
  readonly types?: readonly QuestionType[];
  /**
   * When `true`, the session starts a new round (every question unasked again) instead of
   * finishing. Default `false`.
   */
  readonly repeatRounds?: boolean;
}

/** The question the player is answering now. */
export interface CurrentQuestion {
  /** The question to show. */
  readonly question: Question;
  /** Position of the question in `pack.questions`. */
  readonly questionIndex: number;
  /** `true` when this question was answered wrong earlier and is asked again. */
  readonly comeback: boolean;
}

/** A wrong answer waiting to come back. */
export interface PendingComeback {
  /** Position of the question in `pack.questions`. */
  readonly questionIndex: number;
  /** The question is asked again once this many answers were given. */
  readonly dueAt: number;
}

/** One answered question, as recorded in the session log. */
export interface SessionLogEntry {
  /** 0 based position of this answer in the session. */
  readonly step: number;
  /** Id of the question. */
  readonly questionId: string;
  /** Skill the question practises. */
  readonly skillTag: string;
  /** Type of the question. */
  readonly questionType: QuestionType;
  /** The difficulty written on the question. */
  readonly questionDifficulty: number;
  /** The target difficulty when the question was picked. */
  readonly sessionDifficulty: number;
  /** `true` when this was a comeback question. */
  readonly comeback: boolean;
  /** Whether the answer was right. */
  readonly correct: boolean;
  /** Feedback text from `checkAnswer`. */
  readonly feedback: string;
  /** Points earned by this answer (0 for a wrong answer). */
  readonly points: number;
  /** Total score after this answer. */
  readonly scoreAfter: number;
  /** Right answers in a row after this answer. */
  readonly streakAfter: number;
  /** Target difficulty after this answer. */
  readonly difficultyAfter: number;
}

/** The whole session. Plain data: it can be saved as JSON and restored. */
export interface SessionState {
  /** The pack being played. */
  readonly pack: QuestionPack;
  /** `active` while there is a current question, `finished` afterwards. */
  readonly status: 'active' | 'finished';
  /** The question to answer now, or `null` when the session is finished. */
  readonly current: CurrentQuestion | null;
  /** Adaptive difficulty tracker. `difficulty.level` is the current target. */
  readonly difficulty: DifficultyState;
  /** Total score. Never negative and never goes down. */
  readonly score: number;
  /** Right answers in a row now. */
  readonly streak: number;
  /** Longest run of right answers so far. */
  readonly longestStreak: number;
  /** Number of answers given. */
  readonly answered: number;
  /** Positions in `pack.questions` of questions not asked yet. */
  readonly unasked: readonly number[];
  /** Wrong answers waiting for their comeback, oldest first. */
  readonly comebacks: readonly PendingComeback[];
  /** Answer cap from the options, or `null` for no cap. */
  readonly maxQuestions: number | null;
  /** Questions asked between a wrong answer and its comeback. */
  readonly comebackGap: number;
  /** Copy of `options.repeatRounds` (`false` when not given). */
  readonly repeatRounds: boolean;
  /** 1 for the first round, plus 1 each time a new round starts. */
  readonly round: number;
  /** State of the seeded random generator. */
  readonly rngState: number;
  /** Every answer so far, oldest first. */
  readonly log: readonly SessionLogEntry[];
}

/** Something that happened in the game. */
export type SessionEvent =
  | {
      readonly type: 'answer';
      readonly response: AnswerResponse;
      /** Types to prefer for the question picked after this answer. Same rules as `SessionOptions.types`. */
      readonly types?: readonly QuestionType[];
    }
  | {
      /** Set the streak to 0. Nothing else changes and no log entry is written. */
      readonly type: 'resetStreak';
    };

interface Pick {
  readonly current: CurrentQuestion;
  readonly unasked: readonly number[];
  readonly comebacks: readonly PendingComeback[];
  readonly rngState: number;
  readonly round: number;
}

function questionAt(pack: QuestionPack, index: number): Question {
  const question = pack.questions[index];
  if (question === undefined) throw new RangeError(`No question at index ${index}`);
  return question;
}

/** Choose the next question, or `null` when the session is over. */
function pickNext(state: SessionState, types: readonly QuestionType[] | undefined): Pick | null {
  if (state.maxQuestions !== null && state.answered >= state.maxQuestions) return null;

  // 1. Comebacks first, whatever the type filter.
  const due = state.comebacks.find((c) => c.dueAt <= state.answered);
  const forced = state.unasked.length === 0 ? state.comebacks[0] : undefined;
  const comeback = due ?? forced;
  if (comeback !== undefined) {
    return {
      current: {
        question: questionAt(state.pack, comeback.questionIndex),
        questionIndex: comeback.questionIndex,
        comeback: true,
      },
      unasked: state.unasked,
      comebacks: state.comebacks.filter((c) => c !== comeback),
      rngState: state.rngState,
      round: state.round,
    };
  }

  // 2. New round: everything was asked and no comeback is pending.
  let unasked = state.unasked;
  let round = state.round;
  let exclude = -1;
  if (unasked.length === 0) {
    if (!state.repeatRounds) return null;
    unasked = state.pack.questions.map((_, index) => index);
    round += 1;
    // The question just asked stays unasked, but is not picked first (only with 2 or more questions).
    if (unasked.length > 1 && state.current !== null) exclude = state.current.questionIndex;
  }

  // 3. Eligible pool, then 4. the type filter with a fallback to the whole pool.
  const eligible = exclude < 0 ? unasked : unasked.filter((index) => index !== exclude);
  const wanted =
    types !== undefined && types.length > 0
      ? eligible.filter((index) => types.includes(questionAt(state.pack, index).type))
      : eligible;
  const pool = wanted.length > 0 ? wanted : eligible;

  // 5. Closest difficulty to the target wins. Ties are broken with the seeded generator.
  const target = state.difficulty.level;
  let bestDistance = Infinity;
  let candidates: number[] = [];
  for (const index of pool) {
    const distance = Math.abs(questionAt(state.pack, index).difficulty - target);
    if (distance < bestDistance) {
      bestDistance = distance;
      candidates = [index];
    } else if (distance === bestDistance) {
      candidates.push(index);
    }
  }
  const draw = randomInt(state.rngState, candidates.length);
  const chosen = candidates[draw.value];
  if (chosen === undefined) throw new RangeError('No candidate question');
  return {
    current: { question: questionAt(state.pack, chosen), questionIndex: chosen, comeback: false },
    unasked: unasked.filter((index) => index !== chosen),
    comebacks: state.comebacks,
    rngState: draw.state,
    round,
  };
}

/** Move to the next question, or finish the session. */
function advance(state: SessionState, types: readonly QuestionType[] | undefined): SessionState {
  const pick = pickNext(state, types);
  if (pick === null) return { ...state, status: 'finished', current: null };
  return {
    ...state,
    status: 'active',
    current: pick.current,
    unasked: pick.unasked,
    comebacks: pick.comebacks,
    rngState: pick.rngState,
    round: pick.round,
  };
}

/**
 * Start a session and pick the first question.
 *
 * @param pack A pack that passed `validatePack`.
 * @param options Seed and optional settings, see {@link SessionOptions}. `options.types` filters the first question.
 * @returns The first state. `state.current` holds the first question.
 * @throws {RangeError} When `maxQuestions` is not a positive whole number or `comebackGap` is not a whole number of 0 or more.
 */
export function createSession(pack: QuestionPack, options: SessionOptions): SessionState {
  const maxQuestions = options.maxQuestions ?? null;
  if (maxQuestions !== null && (!Number.isInteger(maxQuestions) || maxQuestions < 1)) {
    throw new RangeError('maxQuestions must be a positive whole number');
  }
  const comebackGap = options.comebackGap ?? DEFAULT_COMEBACK_GAP;
  if (!Number.isInteger(comebackGap) || comebackGap < 0) {
    throw new RangeError('comebackGap must be a whole number of 0 or more');
  }
  const initial: SessionState = {
    pack,
    status: 'active',
    current: null,
    difficulty: createDifficulty(options.startDifficulty ?? DEFAULT_START_DIFFICULTY),
    score: 0,
    streak: 0,
    longestStreak: 0,
    answered: 0,
    unasked: pack.questions.map((_, index) => index),
    comebacks: [],
    maxQuestions,
    comebackGap,
    repeatRounds: options.repeatRounds ?? false,
    round: 1,
    rngState: nextRandom(seedToState(options.seed)).state,
    log: [],
  };
  return advance(initial, options.types);
}

function applyAnswer(
  state: SessionState,
  current: CurrentQuestion,
  response: AnswerResponse,
  types: readonly QuestionType[] | undefined,
): SessionState {
  const { question, questionIndex, comeback } = current;
  const result = checkAnswer(question, response);
  const streak = result.correct ? state.streak + 1 : 0;
  const points = pointsForAnswer(result.correct, streak);
  const score = addPoints(state.score, points);
  const difficulty = updateDifficulty(state.difficulty, result.correct);
  const answered = state.answered + 1;
  const comebacks =
    !comeback && !result.correct
      ? [...state.comebacks, { questionIndex, dueAt: answered + state.comebackGap }]
      : state.comebacks;
  const entry: SessionLogEntry = {
    step: state.answered,
    questionId: question.id,
    skillTag: question.skillTag,
    questionType: question.type,
    questionDifficulty: question.difficulty,
    sessionDifficulty: state.difficulty.level,
    comeback,
    correct: result.correct,
    feedback: result.feedback,
    points,
    scoreAfter: score,
    streakAfter: streak,
    difficultyAfter: difficulty.level,
  };
  return advance(
    {
      ...state,
      difficulty,
      score,
      streak,
      longestStreak: Math.max(state.longestStreak, streak),
      answered,
      comebacks,
      log: [...state.log, entry],
    },
    types,
  );
}

/**
 * Apply one event and return the new state. The old state is not changed.
 *
 * An `answer` event checks the response with `checkAnswer`, updates score,
 * streak and difficulty, adds a log entry and picks the next question. Events
 * sent to a finished session are ignored and the same state is returned.
 *
 * A `resetStreak` event sets the streak to 0 and changes nothing else (score, longest
 * streak, difficulty, current question, comebacks, round and log stay as they are).
 *
 * @param state The current state.
 * @param event What happened.
 * @returns The next state.
 */
export function next(state: SessionState, event: SessionEvent): SessionState {
  if (state.status === 'finished' || state.current === null) return state;
  switch (event.type) {
    case 'answer':
      return applyAnswer(state, state.current, event.response, event.types);
    case 'resetStreak':
      return state.streak === 0 ? state : { ...state, streak: 0 };
  }
}
