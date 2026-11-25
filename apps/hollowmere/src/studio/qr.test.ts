import { describe, expect, it } from 'vitest';
import { QUIET_ZONE, qrMatrix, qrPathData } from './qr';

const LINK = 'https://hw.example.com/?pack=AbCdEfGhIj';

describe('qrMatrix', () => {
  const matrix = qrMatrix(LINK);
  const size = matrix.length;

  it('is a square of 21 + 4 * (version - 1) modules, and the same every time', () => {
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 21) % 4).toBe(0);
    for (const row of matrix) expect(row).toHaveLength(size);
    expect(qrMatrix(LINK)).toEqual(matrix);
  });

  it('has the three finder squares (7 by 7, dark ring, light ring, dark 3 by 3 center)', () => {
    for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]] as const) {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
          // Ring 3 (outer) and 0..1 (center) are dark, ring 2 is light.
          expect(matrix[top + r]?.[left + c], `${top},${left} ${r},${c}`).toBe(ring !== 2);
        }
      }
    }
  });

  it('has the timing pattern: dark and light modules alternate between the finder squares', () => {
    for (let i = 8; i < size - 8; i += 1) {
      expect(matrix[6]?.[i], `row 6 col ${i}`).toBe(i % 2 === 0);
      expect(matrix[i]?.[6], `row ${i} col 6`).toBe(i % 2 === 0);
    }
  });

  it('grows for longer text and differs for different text', () => {
    expect(qrMatrix(LINK + '&x=' + 'a'.repeat(60)).length).toBeGreaterThan(size);
    expect(qrMatrix('https://hw.example.com/?pack=ZzZzZzZzZz')).not.toEqual(matrix);
  });
});

describe('qrPathData', () => {
  it('draws exactly the dark modules, shifted by the quiet zone, and nothing else', () => {
    const matrix = qrMatrix(LINK);
    const path = qrPathData(matrix);
    const dark = matrix.flat().filter(Boolean).length;
    const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];
    expect(runs.map((run) => run[0]).join('')).toBe(path);
    expect(runs.reduce((sum, run) => sum + Number(run[3]), 0)).toBe(dark);
    for (const run of runs) {
      expect(run[3]).toBe(run[4]);
      const x = Number(run[1]) - QUIET_ZONE;
      const y = Number(run[2]) - QUIET_ZONE;
      for (let i = 0; i < Number(run[3]); i += 1) expect(matrix[y]?.[x + i], `${x + i},${y}`).toBe(true);
    }
  });

  it('gives an empty path for an empty matrix and one run for a full row', () => {
    expect(qrPathData([])).toBe('');
    expect(qrPathData([[true, true, true]])).toBe(`M${QUIET_ZONE} ${QUIET_ZONE}h3v1h-3z`);
    expect(qrPathData([[false, true, false, true]])).toBe(`M${QUIET_ZONE + 1} ${QUIET_ZONE}h1v1h-1zM${QUIET_ZONE + 3} ${QUIET_ZONE}h1v1h-1z`);
  });
});
