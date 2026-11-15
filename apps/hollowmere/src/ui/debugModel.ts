/** Draw call budget from the performance requirement (requirements.md, 7). */
export const DRAW_CALL_BUDGET = 300;

/** How often the overlay text is rewritten, in seconds. Keeps the loop quiet and the numbers readable. */
export const DEBUG_REFRESH_SECONDS = 0.25;

/** Frames in the fps average. About one second at 60 fps. */
export const FPS_WINDOW = 60;

/**
 * Rolling fps average over the last `windowSize` frames. The average is frames divided
 * by their total time, so one slow frame weighs what it cost. Uses a fixed buffer and
 * never allocates after construction, so it is safe in the render loop.
 */
export class FpsMeter {
  private readonly deltas: Float64Array;
  private index = 0;
  private count = 0;
  private total = 0;

  constructor(windowSize: number = FPS_WINDOW) {
    this.deltas = new Float64Array(Math.max(1, Math.floor(windowSize)));
  }

  /** Records one frame time in seconds. Non finite and non positive values are ignored. */
  push(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    if (this.count === this.deltas.length) this.total -= this.deltas[this.index] as number;
    else this.count += 1;
    this.deltas[this.index] = deltaSeconds;
    this.total += deltaSeconds;
    this.index = (this.index + 1) % this.deltas.length;
  }

  /** Average frames per second over the window. 0 before the first frame. */
  get fps(): number {
    return this.count === 0 || this.total <= 0 ? 0 : this.count / this.total;
  }

  reset(): void {
    this.index = 0;
    this.count = 0;
    this.total = 0;
  }
}

/** Overlay text, for example `60 fps` and `212 draw calls`. */
export function formatFps(fps: number): string {
  return `${Math.round(Number.isFinite(fps) ? fps : 0)} fps`;
}

export function formatDrawCalls(calls: number): string {
  return `${Math.max(0, Math.round(Number.isFinite(calls) ? calls : 0))} draw calls`;
}

/** True when the draw calls break the budget (300 or more is not "under 300"). */
export function isOverBudget(calls: number): boolean {
  return calls >= DRAW_CALL_BUDGET;
}

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

/** Screenshot file name from a local time, for example `haunted-homework-20261115-190730.png`. */
export function screenshotFilename(date: Date): string {
  const day = `${pad(date.getFullYear(), 4)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `haunted-homework-${day}-${time}.png`;
}
