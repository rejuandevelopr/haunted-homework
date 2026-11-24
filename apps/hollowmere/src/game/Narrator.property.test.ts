import { NARRATOR_LINES } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { subtitleSeconds } from '../rules/subtitles';
import { Narrator } from './Narrator';

type Event =
  | { readonly kind: 'correct'; readonly streak: number }
  | { readonly kind: 'wrong'; readonly explanation: string; readonly feedback: string }
  | { readonly kind: 'comeback' }
  | { readonly kind: 'boss' }
  | { readonly kind: 'finish' }
  | { readonly kind: 'candleOut' }
  | { readonly kind: 'tick'; readonly realDt: number };

const arbEvent: fc.Arbitrary<Event> = fc.oneof(
  fc.record({ kind: fc.constant('correct' as const), streak: fc.integer({ min: 0, max: 12 }) }),
  fc
    .record({
      kind: fc.constant('wrong' as const),
      explanation: fc.string({ minLength: 1, maxLength: 60 }),
      feedback: fc.string({ minLength: 1, maxLength: 60 }),
      sameAsExplanation: fc.boolean(),
    })
    .map(({ kind, explanation, feedback, sameAsExplanation }) => ({
      kind,
      explanation,
      feedback: sameAsExplanation ? explanation : feedback,
    })),
  fc.constant<Event>({ kind: 'comeback' }),
  fc.constant<Event>({ kind: 'boss' }),
  fc.constant<Event>({ kind: 'finish' }),
  fc.constant<Event>({ kind: 'candleOut' }),
  fc.record({ kind: fc.constant('tick' as const), realDt: fc.integer({ min: 0, max: 192 }).map((n) => n / 16) }),
);

interface Trace {
  /** What each event returned: the lines picked, in order. */
  readonly picked: string[];
  /** Every subtitle in the order it started to show, with the real seconds it stayed. */
  readonly shown: { readonly line: string; readonly seconds: number }[];
}

/** Runs the events on a narrator started from `seed`, then plays the queue out. */
function run(narrator: Narrator, seed: number, events: readonly Event[]): Trace {
  narrator.begin(seed);
  const picked: string[] = [];
  const shown: { line: string; seconds: number }[] = [];
  let showing = ''; // the line on screen as the test saw it start, '' when the bar is hidden
  let elapsed = 0; // real seconds the showing line has been on screen

  const tick = (realDt: number): void => {
    const result = narrator.step(realDt);
    if (showing !== '') elapsed += realDt;
    if (result === 0) return;
    // A line ended (or the next one took over): record how long the old one stayed.
    if (showing !== '') shown.push({ line: showing, seconds: elapsed });
    showing = result === 1 ? narrator.line : '';
    elapsed = 0;
  };

  for (const event of events) {
    switch (event.kind) {
      case 'correct':
        narrator.sayCorrect(event.streak);
        break;
      case 'wrong':
        picked.push(...narrator.sayWrong(event.explanation, event.feedback).sequence);
        break;
      case 'comeback':
        picked.push(narrator.sayComeback());
        break;
      case 'boss':
        picked.push(narrator.sayBoss());
        break;
      case 'finish':
        picked.push(narrator.sayFinish());
        break;
      case 'candleOut':
        picked.push(narrator.say('candleOut'));
        break;
      case 'tick':
        tick(event.realDt);
        break;
    }
  }
  for (let guard = 0; guard < 20; guard++) {
    tick(100);
    if (narrator.line === '') break;
  }
  return { picked, shown };
}

describe('Narrator properties', () => {
  // Feature: hollowmere-gameplay, Property 36: Subtitles queue without overlap and replay with the seed
  // **Validates: Requirements 25.9, 25.10**
  it('the same seed and events give the same lines in the same order, and begin restarts the replay', () => {
    fc.assert(
      fc.property(fc.integer(), fc.array(arbEvent, { maxLength: 60 }), (seed, events) => {
        const a = new Narrator();
        const b = new Narrator();
        const first = run(a, seed, events);
        const second = run(b, seed, events);
        expect(second).toEqual(first);
        // The same narrator, begun again with the seed, replays the run.
        expect(run(a, seed, events)).toEqual(first);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 36: Subtitles queue without overlap and replay with the seed
  // **Validates: Requirements 25.9, 25.10**
  it('the narrator shows each subtitle for at least its time, and only lines from the kit or the wrong answer sequence', () => {
    const kitLines = new Set<string>(Object.values(NARRATOR_LINES).flat());
    fc.assert(
      fc.property(fc.integer(), fc.array(arbEvent, { maxLength: 60 }), (seed, events) => {
        const trace = run(new Narrator(), seed, events);
        const picked = new Set(trace.picked);
        for (const { line, seconds } of trace.shown) {
          expect(seconds + 1e-6).toBeGreaterThanOrEqual(subtitleSeconds(line));
          expect(kitLines.has(line) || picked.has(line)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});
