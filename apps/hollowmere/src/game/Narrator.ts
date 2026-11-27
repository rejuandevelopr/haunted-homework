// Mortimer the Radio Ghost (design section 4, "Narrator.ts"). Holds the narrator generator state
// and the subtitle queue, and turns kit lines into subtitles. The triggers of requirement 25 each have a
// method: a correct answer, a streak of 3, a comeback question, the boss, a wrong answer and the finish,
// plus `candleOut` (requirement 11.8). The lines come from the kit (`pickLine`, `wrongAnswerLines`), so the
// app writes no narrator text of its own. These methods run on events, so they may allocate.
import { pickLine, seedToState, wrongAnswerLines, type NarratorCategory, type WrongAnswerLines } from '@hlk/kit';
import { createSubtitleQueue, currentLine, enqueue, step as stepSubtitles, type SubtitleQueue } from '../rules/subtitles';

/** A streak line comes every this many right answers in a row (requirement 25.3). */
export const STREAK_LINE_EVERY = 3;

export class Narrator {
  /** Kit generator state. Replay: the same seed gives the same lines in the same order. */
  private state = 0;
  private queue: SubtitleQueue = createSubtitleQueue();
  /** Lines said about the question that comes next (comeback and boss). `clearForNewQuestion` keeps them. */
  private readonly aboutNext: string[] = [];

  /** A new run: the generator starts from the run seed and the queue is empty. */
  begin(seed: number): void {
    this.state = seedToState(seed);
    this.queue = createSubtitleQueue();
    this.aboutNext.length = 0;
  }

  /**
   * A new question appears: the line on screen and every waiting line go, so a line about the last answer never
   * shows over the next question. Lines said about the new question itself (comeback, boss) stay and show now.
   * The generator state is untouched, so the same seed still gives the same lines.
   */
  clearForNewQuestion(): void {
    this.queue = createSubtitleQueue();
    for (const line of this.aboutNext) enqueue(this.queue, line);
    this.aboutNext.length = 0;
  }

  /** Picks one line of the category with `pickLine`, queues it as a subtitle, and returns it. */
  say(category: NarratorCategory): string {
    const picked = pickLine(category, this.state);
    this.state = picked.state;
    enqueue(this.queue, picked.line);
    return picked.line;
  }

  /**
   * A right answer (requirements 25.1, 25.3): one `correct` line, and one `streak` line after it when the
   * streak the kit reports reaches a multiple of 3.
   *
   * @param streak `session.streak` after the answer.
   */
  sayCorrect(streak: number): void {
    this.say('correct');
    if (streak > 0 && streak % STREAK_LINE_EVERY === 0) this.say('streak');
  }

  /**
   * A wrong answer (requirement 25.2): the lines of `wrongAnswerLines` go into the subtitle queue in the order
   * of its `sequence` (the roast, the distractor reason when there is one, then the explanation). The card keeps
   * the teaching text; the roast never replaces it.
   *
   * @param explanation The question explanation.
   * @param feedback `SessionLogEntry.feedback` of the wrong answer: the distractor reason, or the explanation itself.
   */
  sayWrong(explanation: string, feedback: string): WrongAnswerLines {
    const reason = feedback === explanation ? undefined : feedback;
    const lines = wrongAnswerLines(explanation, this.state, reason);
    this.state = lines.state;
    for (const line of lines.sequence) enqueue(this.queue, line);
    return lines;
  }

  /** The kit picked a comeback question (requirement 25.4). */
  sayComeback(): string {
    const line = this.say('comeback');
    this.aboutNext.push(line);
    return line;
  }

  /** Zone 4 starts, or a boss phase changes (requirement 25.5). */
  sayBoss(): string {
    const line = this.say('boss');
    this.aboutNext.push(line);
    return line;
  }

  /** The results open (requirement 25.6). */
  sayFinish(): string {
    return this.say('finish');
  }

  /**
   * Per frame, real time, no allocation. Returns 1 when a new line starts to show (read it from `line`),
   * -1 when the last line ended and the bar should hide, and 0 when nothing changes.
   */
  step(realDt: number): -1 | 0 | 1 {
    return stepSubtitles(this.queue, realDt);
  }

  /** The subtitle on screen, or an empty string. */
  get line(): string {
    return currentLine(this.queue);
  }
}
