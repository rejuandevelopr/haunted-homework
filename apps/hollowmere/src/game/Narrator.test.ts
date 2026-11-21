import { NARRATOR_LINES } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { subtitleSeconds } from '../rules/subtitles';
import { Narrator } from './Narrator';

describe('Narrator', () => {
  it('says one kit line of the category and shows it as a subtitle for subtitleSeconds', () => {
    const narrator = new Narrator();
    narrator.begin(5);
    const line = narrator.say('candleOut');
    expect(NARRATOR_LINES.candleOut).toContain(line);
    expect(narrator.line).toBe('');
    expect(narrator.step(0.1)).toBe(1);
    expect(narrator.line).toBe(line);
    expect(narrator.step(subtitleSeconds(line) - 0.5)).toBe(0);
    expect(narrator.step(1)).toBe(-1);
    expect(narrator.line).toBe('');
  });

  it('queues lines in order, one at a time', () => {
    const narrator = new Narrator();
    narrator.begin(1);
    const first = narrator.say('candleOut');
    const second = narrator.say('candleOut');
    narrator.step(0);
    expect(narrator.line).toBe(first);
    narrator.step(subtitleSeconds(first) + 0.1);
    expect(narrator.line).toBe(second);
  });

  it('the same seed gives the same lines in the same order, and begin clears the queue', () => {
    const a = new Narrator();
    const b = new Narrator();
    a.begin(42);
    b.begin(42);
    const linesA = [a.say('candleOut'), a.say('candleOut'), a.say('candleOut')];
    const linesB = [b.say('candleOut'), b.say('candleOut'), b.say('candleOut')];
    expect(linesA).toEqual(linesB);

    a.begin(42);
    expect(a.step(0)).toBe(0);
    expect(a.line).toBe('');
    expect(a.say('candleOut')).toBe(linesA[0]);
  });
});
