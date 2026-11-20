import { describe, expect, it } from 'vitest';
import { PerfStats, emptyPerfSnapshot } from './perfStats';

describe('PerfStats', () => {
  it('reports zeros before the first frame', () => {
    expect(new PerfStats(4).summarize(emptyPerfSnapshot())).toEqual(emptyPerfSnapshot());
  });

  it('averages fps by total time and tracks the slowest frame and the draw calls', () => {
    const stats = new PerfStats(4);
    stats.push(0.01, 100);
    stats.push(0.01, 200);
    stats.push(0.02, 150);
    const out = stats.summarize(emptyPerfSnapshot());
    expect(out.frames).toBe(3);
    expect(out.fpsAvg).toBeCloseTo(3 / 0.04);
    expect(out.fpsMin).toBeCloseTo(50);
    expect(out.drawCallsMax).toBe(200);
    expect(out.drawCallsAvg).toBeCloseTo(150);
  });

  it('keeps only the last window of frames and ignores bad frame times', () => {
    const stats = new PerfStats(2);
    stats.push(0.5, 900);
    stats.push(0.01, 10);
    stats.push(0.01, 20);
    stats.push(0, 5000);
    stats.push(Number.NaN, 5000);
    const out = stats.summarize(emptyPerfSnapshot());
    expect(out.frames).toBe(2);
    expect(out.fpsMin).toBeCloseTo(100);
    expect(out.drawCallsMax).toBe(20);
  });
});
