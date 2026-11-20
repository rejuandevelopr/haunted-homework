// The only place in the app that calls `createSession` and `next` (requirements 1.5, 1.8).
// Everything else reads the session through `SessionHost.state`. The streak changes only
// through kit events, so the app holds no streak value of its own.
import {
  createSession,
  next,
  type AnswerResponse,
  type QuestionPack,
  type QuestionType,
  type SessionLogEntry,
  type SessionState,
} from '@hlk/kit';

/** The part of `crypto` that a seed needs. Tests pass their own. */
export type RandomSource = Pick<Crypto, 'getRandomValues'>;

/**
 * A new run seed: one unsigned 32 bit integer from `crypto.getRandomValues`.
 * The kit turns it into the session generator state (`seedToState`).
 */
export function randomSeed(source: RandomSource = globalThis.crypto): number {
  const buffer = new Uint32Array(1);
  source.getRandomValues(buffer);
  return buffer[0] ?? 0;
}

export class SessionHost {
  private session: SessionState | null = null;

  /** True after `start`. */
  get started(): boolean {
    return this.session !== null;
  }

  /** The session. Read score, streak, longest streak and the current question from here. */
  get state(): SessionState {
    if (this.session === null) throw new Error('SessionHost: no session started');
    return this.session;
  }

  /** The newest log entry, or null before the first answer. */
  get lastEntry(): SessionLogEntry | null {
    return this.session?.log[this.session.log.length - 1] ?? null;
  }

  /**
   * Starts a new session, which replaces the old one (start of a run, confirmed restart, play again).
   * Difficulty starts at 1, rounds repeat so a short pack still fills the level, and there is no answer cap
   * (requirement 12.3).
   *
   * @param pack A pack that passed `validatePack`.
   * @param seed From `randomSeed`, or the dev `?seed=` override.
   * @param types The types Zone 1 prefers, for the first question.
   */
  start(pack: QuestionPack, seed: number, types: readonly QuestionType[]): void {
    this.session = createSession(pack, { seed, startDifficulty: 1, repeatRounds: true, types });
  }

  /**
   * Gives an answer with the kit `answer` event.
   *
   * @param response The player's answer to the current question.
   * @param types Types to prefer for the question picked after this answer (requirement 1.3).
   * @returns The log entry the kit appended. Read correctness and feedback from it (requirement 1.4).
   */
  answer(response: AnswerResponse, types: readonly QuestionType[]): SessionLogEntry {
    const before = this.state;
    const after = next(before, { type: 'answer', response, types });
    const entry = after.log[after.log.length - 1];
    if (entry === undefined || after.log.length !== before.log.length + 1) {
      throw new Error('SessionHost: the session did not take the answer');
    }
    this.session = after;
    return entry;
  }

  /** Sets the streak to 0 after a candle out. Nothing else changes and no log entry is written. */
  resetStreak(): void {
    this.session = next(this.state, { type: 'resetStreak' });
  }
}
