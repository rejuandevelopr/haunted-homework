import { describe, expect, it } from 'vitest';
import { SUBTITLE_CAPACITY, createSubtitleQueue, currentLine, enqueue, step, subtitleSeconds } from './subtitles';

describe('subtitleSeconds', () => {
  it('is 2 seconds plus 0.05 per character', () => {
    expect(subtitleSeconds('')).toBe(2);
    expect(subtitleSeconds('x'.repeat(20))).toBeCloseTo(3, 10);
    expect(subtitleSeconds('x'.repeat(100))).toBeCloseTo(7, 10);
  });
});

describe('subtitle queue', () => {
  it('shows nothing while empty', () => {
    const q = createSubtitleQueue();
    expect(step(q, 1)).toBe(0);
    expect(currentLine(q)).toBe('');
  });

  it('shows lines one at a time, in order, each for its own time', () => {
    const q = createSubtitleQueue();
    const a = 'a'.repeat(20); // 3 s
    const b = 'b'.repeat(40); // 4 s
    enqueue(q, a);
    enqueue(q, b);

    expect(step(q, 0.25)).toBe(1);
    expect(currentLine(q)).toBe(a);
    expect(step(q, 2.5)).toBe(0); // 2.5 of 3 s used
    expect(currentLine(q)).toBe(a);
    expect(step(q, 0.5)).toBe(1); // a ends, b starts at once
    expect(currentLine(q)).toBe(b);
    expect(step(q, 3.5)).toBe(0);
    expect(step(q, 0.5)).toBe(-1); // b ends, the bar hides
    expect(currentLine(q)).toBe('');
    expect(step(q, 1)).toBe(0);
  });

  it('starts a line queued later after the bar was hidden', () => {
    const q = createSubtitleQueue();
    enqueue(q, 'one');
    step(q, 0);
    step(q, 10);
    enqueue(q, 'two');
    expect(step(q, 0.1)).toBe(1);
    expect(currentLine(q)).toBe('two');
  });

  it('keeps the line on screen and the newest line when more than 8 are queued', () => {
    const q = createSubtitleQueue();
    for (let i = 0; i < SUBTITLE_CAPACITY; i++) enqueue(q, `line ${i}`);
    expect(step(q, 0)).toBe(1); // line 0 on screen
    enqueue(q, 'newest'); // drops line 1, the oldest waiting
    expect(q.count).toBe(SUBTITLE_CAPACITY);

    const shown: string[] = [currentLine(q)];
    for (let guard = 0; guard < 20; guard++) {
      const r = step(q, 100);
      if (r === 1) shown.push(currentLine(q));
      if (r === -1) break;
    }
    expect(shown).toEqual(['line 0', 'line 2', 'line 3', 'line 4', 'line 5', 'line 6', 'line 7', 'newest']);
  });
});
