// Mortimer the Radio Ghost (design section 4, "Narrator.ts"). Holds the narrator generator state
// and the subtitle queue, and turns kit lines into subtitles. In the MUST tier it is used only for
// `candleOut` (requirement 11.8); the SHOULD tier adds the other triggers of requirement 25.
// The lines come from the kit (`pickLine`), so the app writes no narrator text of its own.
import { pickLine, seedToState, type NarratorCategory } from '@hlk/kit';
import { createSubtitleQueue, currentLine, enqueue, step as stepSubtitles, type SubtitleQueue } from '../rules/subtitles';

export class Narrator {
  /** Kit generator state. Replay: the same seed gives the same lines in the same order. */
  private state = 0;
  private queue: SubtitleQueue = createSubtitleQueue();

  /** A new run: the generator starts from the run seed and the queue is empty. */
  begin(seed: number): void {
    this.state = seedToState(seed);
    this.queue = createSubtitleQueue();
  }

  /** Picks one line of the category with `pickLine`, queues it as a subtitle, and returns it. */
  say(category: NarratorCategory): string {
    const picked = pickLine(category, this.state);
    this.state = picked.state;
    enqueue(this.queue, picked.line);
    return picked.line;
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
