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

  it('clearForNewQuestion drops the line on screen and the waiting lines, and keeps the lines about the new question', () => {
    const narrator = new Narrator();
    narrator.begin(3);
    narrator.sayWrong('Because.', 'Because.');
    const comeback = narrator.sayComeback();
    narrator.step(0);
    expect(narrator.line).not.toBe('');

    narrator.clearForNewQuestion();
    expect(narrator.line).toBe('');
    const shown: string[] = [];
    for (let guard = 0; guard < 20; guard++) {
      const change = narrator.step(1000);
      if (change === 1) shown.push(narrator.line);
      if (change === -1) break;
    }
    expect(shown).toEqual([comeback]);

    // Said once: the next new question has nothing left to keep.
    narrator.clearForNewQuestion();
    expect(narrator.step(0)).toBe(0);
  });

  it('clearForNewQuestion keeps the boss line of the new phase, and does not change which lines come next', () => {
    const a = new Narrator();
    const b = new Narrator();
    a.begin(11);
    b.begin(11);
    a.say('correct');
    const boss = a.sayBoss();
    a.clearForNewQuestion();
    a.step(0);
    expect(a.line).toBe(boss);

    b.say('correct');
    b.sayBoss();
    expect(a.say('candleOut')).toBe(b.say('candleOut'));
  });

  /** Plays the queue out and returns every subtitle in the order it showed. */
  function drain(narrator: Narrator): string[] {
    const shown: string[] = [];
    for (let guard = 0; guard < 50; guard++) {
      const change = narrator.step(1000);
      if (change === 1) shown.push(narrator.line);
      if (change === -1) break;
    }
    return shown;
  }

  it('a right answer says one correct line, and adds a streak line only at a multiple of 3', () => {
    for (const [streak, count] of [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 2],
      [4, 1],
      [6, 2],
    ] as const) {
      const narrator = new Narrator();
      narrator.begin(9);
      narrator.sayCorrect(streak);
      const shown = drain(narrator);
      expect(shown).toHaveLength(count);
      expect(NARRATOR_LINES.correct).toContain(shown[0]);
      if (count === 2) expect(NARRATOR_LINES.streak).toContain(shown[1]);
    }
  });

  it('a wrong answer queues the roast, then the reason, then the explanation, in the order of the kit sequence', () => {
    const narrator = new Narrator();
    narrator.begin(3);
    const lines = narrator.sayWrong('Because 2/4 is 1/2.', 'You added the tops and the bottoms.');
    expect(NARRATOR_LINES.wrong).toContain(lines.roast);
    expect(lines.sequence).toEqual([lines.roast, 'You added the tops and the bottoms.', 'Because 2/4 is 1/2.']);
    expect(drain(narrator)).toEqual([...lines.sequence]);
  });

  it('a wrong answer whose feedback is the explanation queues only the roast and the explanation', () => {
    const narrator = new Narrator();
    narrator.begin(3);
    const lines = narrator.sayWrong('Because 2/4 is 1/2.', 'Because 2/4 is 1/2.');
    expect(lines.sequence).toEqual([lines.roast, 'Because 2/4 is 1/2.']);
    expect(drain(narrator)).toEqual([...lines.sequence]);
  });

  it('comeback, boss and finish each say one line of their kit category', () => {
    const narrator = new Narrator();
    narrator.begin(11);
    narrator.sayComeback();
    narrator.sayBoss();
    narrator.sayFinish();
    const shown = drain(narrator);
    expect(shown).toHaveLength(3);
    expect(NARRATOR_LINES.comeback).toContain(shown[0]);
    expect(NARRATOR_LINES.boss).toContain(shown[1]);
    expect(NARRATOR_LINES.finish).toContain(shown[2]);
  });

  it('the same seed gives the same wrong answer roast', () => {
    const a = new Narrator();
    const b = new Narrator();
    a.begin(77);
    b.begin(77);
    expect(a.sayWrong('e', 'r').roast).toBe(b.sayWrong('e', 'r').roast);
  });
});
