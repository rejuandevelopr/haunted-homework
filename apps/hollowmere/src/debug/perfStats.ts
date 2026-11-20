/** Frames in the rolling window. About 30 seconds at 60 fps. */
export const PERF_WINDOW = 1800;

/** The numbers the perf script reads. Plain fields, so a browser automation tool can serialize them. */
export interface PerfSnapshot {
  /** Frames in the window. */
  frames: number;
  /** Average frames per second over the window (frames divided by their total time). */
  fpsAvg: number;
  /** Slowest frame of the window, as frames per second. */
  fpsMin: number;
  /** Most draw calls in one frame of the window. */
  drawCallsMax: number;
  /** Average draw calls per frame over the window. */
  drawCallsAvg: number;
}

export function emptyPerfSnapshot(): PerfSnapshot {
  return { frames: 0, fpsAvg: 0, fpsMin: 0, drawCallsMax: 0, drawCallsAvg: 0 };
}

/**
 * Rolling fps and draw call statistics over the last `windowSize` frames.
 * `push` is O(1) and allocation free; `summarize` walks the window and writes into a
 * snapshot you pass in, so it allocates nothing either.
 */
export class PerfStats {
  private readonly deltas: Float64Array;
  private readonly calls: Float64Array;
  private index = 0;
  private count = 0;

  constructor(windowSize: number = PERF_WINDOW) {
    const size = Math.max(1, Math.floor(windowSize));
    this.deltas = new Float64Array(size);
    this.calls = new Float64Array(size);
  }

  /** Records one frame. Non finite and non positive frame times are ignored. */
  push(deltaSeconds: number, drawCalls: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    this.deltas[this.index] = deltaSeconds;
    this.calls[this.index] = Number.isFinite(drawCalls) ? drawCalls : 0;
    this.index = (this.index + 1) % this.deltas.length;
    if (this.count < this.deltas.length) this.count += 1;
  }

  summarize(out: PerfSnapshot): PerfSnapshot {
    let total = 0;
    let slowest = 0;
    let callsTotal = 0;
    let callsMax = 0;
    for (let i = 0; i < this.count; i += 1) {
      const delta = this.deltas[i] as number;
      const calls = this.calls[i] as number;
      total += delta;
      if (delta > slowest) slowest = delta;
      callsTotal += calls;
      if (calls > callsMax) callsMax = calls;
    }
    out.frames = this.count;
    out.fpsAvg = this.count === 0 ? 0 : this.count / total;
    out.fpsMin = slowest > 0 ? 1 / slowest : 0;
    out.drawCallsMax = callsMax;
    out.drawCallsAvg = this.count === 0 ? 0 : callsTotal / this.count;
    return out;
  }

  reset(): void {
    this.index = 0;
    this.count = 0;
  }
}
