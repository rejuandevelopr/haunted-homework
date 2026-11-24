import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SUBTITLE_CAPACITY, createSubtitleQueue, currentLine, enqueue, step, subtitleSeconds } from './subtitles';

type Op = { readonly kind: 'enqueue'; readonly text: string } | { readonly kind: 'tick'; readonly realDt: number };

// Multiples of 1/16 are exact in floating point. Up to 12 s, so a tick can end the longest line.
const arbDt = fc.integer({ min: 0, max: 192 }).map((n) => n / 16);

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('enqueue' as const), text: fc.string({ maxLength: 90 }) }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('tick' as const), realDt: arbDt }) },
);

const EPS = 1e-6;

describe('subtitle queue properties', () => {
  // Feature: hollowmere-gameplay, Property 36: Subtitles queue without overlap and replay with the seed
  // **Validates: Requirements 25.9, 25.10**
  it('one line shows at a time, in queue order, each for at least 2 + 0.05 * length seconds', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 80 }), (ops) => {
        const q = createSubtitleQueue();
        // Every queued line gets a unique index prefix, so order and identity can be checked.
        const queued: string[] = [];
        let drops = 0;
        const shownIndices: number[] = [];
        let showing = ''; // the line the test last saw start, '' when the bar is hidden
        let elapsed = 0; // real seconds the showing line has been on screen

        const indexOf = (line: string): number => Number(line.slice(0, line.indexOf(':')));

        const tick = (realDt: number): void => {
          const result = step(q, realDt);
          if (showing !== '') elapsed += realDt;
          if (result === 0) {
            // Nothing changed: the same line stays, and it has not outlived its time by more than this tick.
            expect(currentLine(q)).toBe(showing);
            if (showing !== '') expect(elapsed).toBeLessThan(subtitleSeconds(showing) + EPS);
            return;
          }
          // A line ended or a new one started: the line that was showing had its full time.
          if (showing !== '') expect(elapsed + EPS).toBeGreaterThanOrEqual(subtitleSeconds(showing));
          showing = '';
          elapsed = 0;
          if (result === 1) {
            showing = currentLine(q);
            expect(showing).not.toBe('');
            shownIndices.push(indexOf(showing));
          } else {
            expect(currentLine(q)).toBe('');
          }
        };

        for (const op of ops) {
          if (op.kind === 'enqueue') {
            const line = `${queued.length}:${op.text}`;
            const before = q.count;
            enqueue(q, line);
            queued.push(line);
            if (before === SUBTITLE_CAPACITY) {
              drops++;
              expect(q.count).toBe(SUBTITLE_CAPACITY);
            } else {
              expect(q.count).toBe(before + 1);
            }
            // Enqueueing never changes the line on screen.
            expect(currentLine(q)).toBe(showing);
          } else {
            tick(op.realDt);
          }
          expect(q.count).toBeLessThanOrEqual(SUBTITLE_CAPACITY);
        }

        // Play the rest out: each tick is long enough to end any line.
        for (let guard = 0; guard < SUBTITLE_CAPACITY + 2 && (q.count > 0 || showing !== ''); guard++) tick(100);
        expect(q.count).toBe(0);
        expect(currentLine(q)).toBe('');

        // Lines show in the order queued, and none repeats.
        for (let i = 1; i < shownIndices.length; i++) expect(shownIndices[i]!).toBeGreaterThan(shownIndices[i - 1]!);
        // A line is lost only when the queue was full at enqueue time.
        expect(shownIndices.length + drops).toBe(queued.length);
        // The newest line is always kept.
        if (queued.length > 0) expect(shownIndices[shownIndices.length - 1]).toBe(queued.length - 1);
      }),
      { numRuns: 200 },
    );
  });
});
