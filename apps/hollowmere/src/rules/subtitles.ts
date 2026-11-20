// Pure: the subtitle queue (design 3.13). Per frame timer over a ring buffer of 8 lines, made once.
// One line shows at a time, in the order queued, each for `subtitleSeconds`. Real time, no DOM, no three.js.

/** Most lines the queue holds, the showing one included. */
export const SUBTITLE_CAPACITY = 8;

/** How long a line shows: 2 seconds plus 0.05 per character (requirement 25.9). */
export function subtitleSeconds(text: string): number {
  return 2 + 0.05 * text.length;
}

export interface SubtitleQueue {
  /** Ring buffer of `SUBTITLE_CAPACITY` slots. */
  readonly lines: string[];
  /** Slot of the oldest line. While `left > 0` this is the line on screen. */
  head: number;
  /** Lines held, the showing one included. */
  count: number;
  /** Seconds the showing line has left. 0 when no line shows. */
  left: number;
}

export function createSubtitleQueue(): SubtitleQueue {
  return { lines: new Array<string>(SUBTITLE_CAPACITY).fill(''), head: 0, count: 0, left: 0 };
}

/**
 * Adds a line at the end. When the queue is full, the oldest waiting line is dropped (never the one on screen),
 * so the newest line, for example the candle out line, is always kept.
 */
export function enqueue(q: SubtitleQueue, line: string): void {
  if (q.count === SUBTITLE_CAPACITY) {
    const keep = q.left > 0 ? 1 : 0;
    for (let k = keep; k < SUBTITLE_CAPACITY - 1; k++) {
      q.lines[(q.head + k) % SUBTITLE_CAPACITY] = q.lines[(q.head + k + 1) % SUBTITLE_CAPACITY]!;
    }
    q.count = SUBTITLE_CAPACITY - 1;
  }
  q.lines[(q.head + q.count) % SUBTITLE_CAPACITY] = line;
  q.count++;
}

/** The line on screen, or an empty string when none shows. */
export function currentLine(q: SubtitleQueue): string {
  return q.left > 0 ? (q.lines[q.head] ?? '') : '';
}

/**
 * Per frame, with the real delta. Returns 1 when a new line starts to show (read it with `currentLine`),
 * -1 when the last line ended and the bar should hide, and 0 when nothing changes.
 */
export function step(q: SubtitleQueue, realDt: number): -1 | 0 | 1 {
  if (q.left > 0) {
    if (realDt > 0) q.left -= realDt;
    if (q.left > 0) return 0;
    q.left = 0;
    q.lines[q.head] = '';
    q.head = (q.head + 1) % SUBTITLE_CAPACITY;
    q.count--;
    if (q.count === 0) return -1;
  } else if (q.count === 0) {
    return 0;
  }
  q.left = subtitleSeconds(q.lines[q.head] ?? '');
  return 1;
}
