// Pure: what the Lesson Studio tells a teacher when making a lesson fails. One kind sentence per error code.
// Technical details (validator messages) go in `details`, shown folded away, never in the sentence.

/** Error codes of the API, plus two that only the browser can know about. */
export type FailureCode =
  | 'bad_request'
  | 'rate_limited'
  | 'daily_cap'
  | 'generation_failed'
  | 'upstream_unavailable'
  | 'network'
  | 'timeout';

/** Every failure code, for tests and for checking a code that came from the network. */
export const FAILURE_CODES: readonly FailureCode[] = [
  'bad_request',
  'rate_limited',
  'daily_cap',
  'generation_failed',
  'upstream_unavailable',
  'network',
  'timeout',
];

/** A failed attempt, ready to show. */
export interface StudioFailure {
  readonly code: FailureCode;
  /** One kind sentence a teacher can act on. Written with `textContent`. */
  readonly message: string;
  /** Readable problems (what to fix in the form, or what the fairness check found). May be empty. */
  readonly details: readonly string[];
}

/** True when `value` is a code the Studio has a message for. */
export function isFailureCode(value: unknown): value is FailureCode {
  return typeof value === 'string' && (FAILURE_CODES as readonly string[]).includes(value);
}

function minutesText(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return 'a little while';
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes === 1 ? 'about a minute' : `about ${minutes} minutes`;
}

/**
 * @param code What went wrong.
 * @param options Details to list, and how long the server asked the teacher to wait.
 */
export function failureFor(code: FailureCode, options: { details?: readonly string[]; retryAfterSeconds?: number } = {}): StudioFailure {
  const details = options.details ?? [];
  switch (code) {
    case 'bad_request':
      return { code, message: 'Something in the form needs another look.', details };
    case 'rate_limited':
      return { code, message: `That is five lessons this hour. Please try again in ${minutesText(options.retryAfterSeconds)}.`, details };
    case 'daily_cap':
      return { code, message: 'The lesson ghosts are resting for today. Please come back tomorrow.', details };
    case 'generation_failed':
      return {
        code,
        message: 'The spirits could not write a fair set of questions this time. Try again, or add a few notes about the topic to help them.',
        details,
      };
    case 'upstream_unavailable':
      return { code, message: 'The spirits are not answering right now. Please try again in a minute.', details };
    case 'network':
      return { code, message: 'The spirits could not be reached. Check your internet connection and try again.', details };
    case 'timeout':
      return { code, message: 'That is taking too long. Please try again in a minute.', details };
  }
}
