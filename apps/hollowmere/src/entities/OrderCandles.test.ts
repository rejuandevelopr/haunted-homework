import * as fc from 'fast-check';
import { Color, Matrix4, Vector3, type InstancedBufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../render/palette';
import { createTargetSet, MAX_TARGETS, nthFromLeft, TargetKind } from '../rules/hitscan';
import { createOrderPuzzle, shootCandle } from '../rules/orderPuzzle';
import { signSlotUv, type SignUv } from '../rules/signAtlas';
import { fitSign } from '../rules/signLayout';
import {
  CANDLE_SPACING,
  MAX_CANDLES,
  OrderCandles,
  SHELF_HEIGHT,
  TAG_METERS_PER_PX,
  WAX_FLASH_BOOST,
  WAX_HEIGHT,
  type CandleOrigin,
} from './OrderCandles';
import { SignAtlas, type SignCanvas, type SignContext2D } from './SignAtlas';

interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly lineWidth: number;
  readonly fillStyle: unknown;
}

/** A 2D canvas stand in: records every call, measures text at 0.6 of the font size per character. */
function recordingCanvas(): { canvas: SignCanvas; calls: Call[] } {
  const calls: Call[] = [];
  const ctx = {
    fillStyle: '' as unknown,
    strokeStyle: '' as unknown,
    lineWidth: 1,
    lineJoin: 'miter',
    font: '10px serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    measureText(text: string) {
      return { width: text.length * Number.parseFloat(String(this.font)) * 0.6 };
    },
  } as Record<string, unknown> & { lineWidth: number; fillStyle: unknown };
  for (const name of ['clearRect', 'fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'arc', 'fill', 'stroke', 'fillText']) {
    ctx[name] = (...args: unknown[]) => {
      calls.push({ name, args, lineWidth: ctx.lineWidth, fillStyle: ctx.fillStyle });
    };
  }
  const canvas: SignCanvas = { width: 0, height: 0, getContext: () => ctx as unknown as SignContext2D };
  return { canvas, calls };
}

const ITEMS = ['Mix the batter', 'Bake for <b>20</b> minutes', 'Let the cake cool down on a rack for an hour', 'Eat'];

function make(): { row: OrderCandles; calls: Call[] } {
  const { canvas, calls } = recordingCanvas();
  return { row: new OrderCandles(new SignAtlas(canvas)), calls };
}

function items(n: number): string[] {
  return Array.from({ length: n }, (_, i) => 'Step ' + String(i + 1));
}

/** Instance matrix scale of the flame of candle `i`. */
function flameScale(row: OrderCandles, i: number): Vector3 {
  return decomposed(row.flames, i).scale;
}

function decomposed(mesh: { getMatrixAt(i: number, m: Matrix4): void }, i: number): { position: Vector3; scale: Vector3 } {
  // Read the elements: `Matrix4.decompose` reports scale 1 for a zero scale matrix, which is what an unlit flame has.
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  const e = m.elements;
  return {
    position: new Vector3(e[12], e[13], e[14]),
    scale: new Vector3(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[4]!, e[5]!, e[6]!), Math.hypot(e[8]!, e[9]!, e[10]!)),
  };
}

function settle(row: OrderCandles): void {
  for (let i = 0; i < 30; i++) row.update(0.1);
}

describe('OrderCandles', () => {
  it('draws the row with four meshes whatever the item count (shelf, wax, flames, tags)', () => {
    const { row } = make();
    expect(row.object.children).toEqual([row.shelf, row.wax, row.flames, row.tags]);
    expect(row.visible).toBe(false);
    for (const mesh of [row.wax, row.flames, row.tags]) expect(mesh.instanceMatrix.count).toBe(MAX_CANDLES);
    for (const n of [2, MAX_CANDLES]) {
      row.show({ items: items(n), highContrast: false });
      expect(row.visible).toBe(true);
      expect(row.count).toBe(n);
      for (const mesh of [row.wax, row.flames, row.tags]) expect(mesh.count).toBe(n);
      expect(row.object.children).toHaveLength(4);
    }
    row.hide();
    expect(row.visible).toBe(false);
    expect(row.count).toBe(0);
  });

  it('refuses more than 8 items and hides on an empty list', () => {
    const { row } = make();
    expect(() => row.show({ items: items(MAX_CANDLES + 1), highContrast: false })).toThrow(RangeError);
    row.show({ items: items(3), highContrast: false });
    row.show({ items: [], highContrast: false });
    expect(row.visible).toBe(false);
  });

  it('writes each number and item text unchanged with fillText only (requirement 9.3)', () => {
    const { row, calls } = make();
    row.show({ items: ITEMS, highContrast: false });
    const texts = calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string);
    let index = 0;
    ITEMS.forEach((item, i) => {
      expect(texts[index]).toBe(String(i + 1));
      index += 1;
      const lines = fitSign(item, row.atlas.measure).lines.length;
      expect(texts.slice(index, index + lines).join(' ')).toBe(item);
      index += lines;
    });
    expect(index).toBe(texts.length);
    // Pack text never becomes markup: the angle brackets stay in the string.
    expect(texts.join(' ')).toContain('<b>20</b>');
  });

  it('draws a pumpkin number disc and a 6 px border by default and a 14 px border in high contrast', () => {
    const plain = make();
    plain.row.show({ items: items(3), highContrast: false });
    expect(plain.calls.filter((c) => c.name === 'strokeRect').map((c) => c.lineWidth)).toEqual([6, 6, 6]);
    expect(plain.calls.filter((c) => c.name === 'arc')).toHaveLength(3);
    const disc = plain.calls.filter((c) => c.name === 'fill').map((c) => c.fillStyle);
    expect(disc).toEqual([PALETTE.pumpkin, PALETTE.pumpkin, PALETTE.pumpkin]);
    const contrast = make();
    contrast.row.show({ items: items(3), highContrast: true });
    expect(contrast.calls.filter((c) => c.name === 'strokeRect').map((c) => c.lineWidth)).toEqual([14, 14, 14]);
  });

  it('points each tag at its own atlas slot and sizes it from the drawn tag', () => {
    const { row } = make();
    row.show({ items: ITEMS, highContrast: false });
    const attribute = row.tags.geometry.getAttribute('hlkSignUv') as InstancedBufferAttribute;
    const expected: SignUv = { offsetU: 0, offsetV: 0, scaleU: 0, scaleV: 0 };
    ITEMS.forEach((item, i) => {
      const layout = fitSign(item, row.atlas.measure);
      signSlotUv(i, layout.widthPx, layout.heightPx, expected);
      expect(attribute.getX(i)).toBeCloseTo(expected.offsetU, 6);
      expect(attribute.getY(i)).toBeCloseTo(expected.offsetV, 6);
      expect(attribute.getZ(i)).toBeCloseTo(expected.scaleU, 6);
      expect(attribute.getW(i)).toBeCloseTo(expected.scaleV, 6);
      const scale = decomposed(row.tags, i).scale;
      expect(scale.x).toBeCloseTo(layout.widthPx * TAG_METERS_PER_PX, 6);
      expect(scale.x).toBeLessThanOrEqual(CANDLE_SPACING);
    });
  });

  it('lines the candles up left to right, one every spacing, centered on the anchor', () => {
    const { row } = make();
    row.show({ items: items(4), highContrast: false });
    row.placeAt(2, 0, -8);
    const set = createTargetSet();
    row.writeTargets(set);
    expect(set.count).toBe(4);
    const xs = Array.from({ length: 4 }, (_, i) => set.x[i]!);
    expect(xs[0]).toBeCloseTo(2 - 1.5 * CANDLE_SPACING, 5);
    expect(xs[3]).toBeCloseTo(2 + 1.5 * CANDLE_SPACING, 5);
    for (let i = 0; i < 4; i++) {
      expect(set.z[i]).toBeCloseTo(-8, 5);
      expect(set.kind[i]).toBe(TargetKind.Candle);
      expect(set.ref[i]).toBe(i);
      expect(set.answerTarget[i]).toBe(1);
      expect(set.y[i]).toBeGreaterThan(SHELF_HEIGHT);
    }
  });

  it('turns the targets with the yaw of the row', () => {
    const { row } = make();
    row.show({ items: items(3), highContrast: false });
    row.placeAt(0, 0, 0, Math.PI / 2);
    const set = createTargetSet();
    row.writeTargets(set);
    // A row turned a quarter round lies along -Z: candle 1 is nearest to +Z.
    expect(set.x[0]).toBeCloseTo(0, 5);
    expect(set.z[0]).toBeCloseTo(CANDLE_SPACING, 5);
    expect(set.z[2]).toBeCloseTo(-CANDLE_SPACING, 5);
  });

  it('answers digit keys: the Nth candle from the left of the screen (requirement 9.9)', () => {
    const { row } = make();
    row.show({ items: items(MAX_CANDLES), highContrast: false });
    row.placeAt(0, 0, -6);
    const set = createTargetSet();
    row.writeTargets(set);
    for (let i = 0; i < set.count; i++) {
      set.screenX[i] = set.x[i]!;
      set.onScreen[i] = 1;
    }
    for (let n = 1; n <= MAX_CANDLES; n++) {
      const target = nthFromLeft(set, n);
      expect(row.itemAt(set, target)).toBe(n - 1);
    }
    expect(nthFromLeft(set, MAX_CANDLES + 1)).toBe(-1);
  });

  it('writes no targets while hidden, keeps within the set capacity and ignores other kinds in itemAt', () => {
    const { row } = make();
    const set = createTargetSet();
    row.writeTargets(set);
    expect(set.count).toBe(0);
    row.show({ items: items(5), highContrast: false });
    set.count = MAX_TARGETS - 2;
    row.writeTargets(set);
    expect(set.count).toBe(MAX_TARGETS);
    set.kind[0] = TargetKind.Wisp;
    set.ref[0] = 1;
    expect(row.itemAt(set, 0)).toBe(-1);
    expect(row.itemAt(set, -1)).toBe(-1);
    expect(row.itemAt(set, MAX_TARGETS)).toBe(-1);
  });

  it('starts with every flame out, lights the shot candles and puts the undone one out', () => {
    const { row } = make();
    row.show({ items: items(4), highContrast: false });
    for (let i = 0; i < 4; i++) expect(flameScale(row, i).y).toBe(0);
    let puzzle = createOrderPuzzle(4);
    puzzle = shootCandle(shootCandle(puzzle, 2), 0);
    row.setLit(puzzle.lit);
    expect(row.litCount).toBe(2);
    expect(row.isLit(2)).toBe(true);
    expect(row.isLit(1)).toBe(false);
    settle(row);
    expect(flameScale(row, 2).y).toBeGreaterThan(0.1);
    expect(flameScale(row, 0).y).toBeGreaterThan(0.1);
    expect(flameScale(row, 1).y).toBe(0);
    // The undo of the most recently lit candle (item 0) puts it out again.
    puzzle = shootCandle(puzzle, 0);
    row.setLit(puzzle.lit);
    settle(row);
    expect(flameScale(row, 0).y).toBe(0);
    expect(flameScale(row, 2).y).toBeGreaterThan(0.1);
  });

  it('keeps a flame base on the wick while it grows, and flares a new flame above its resting size', () => {
    const { row } = make();
    row.show({ items: items(2), highContrast: false });
    row.setLit([1]);
    let top = 0;
    for (let i = 0; i < 40; i++) {
      row.update(1 / 60);
      const { position, scale } = decomposed(row.flames, 1);
      top = Math.max(top, scale.y);
      expect(position.y - scale.y / 2).toBeCloseTo(SHELF_HEIGHT + WAX_HEIGHT + 0.02, 5);
    }
    settle(row);
    // The resting flame is 0.22 m tall and flickers by at most 8 percent; the flare goes well over that.
    expect(top).toBeGreaterThan(0.22 * 1.08);
    expect(flameScale(row, 1).y).toBeLessThanOrEqual(0.22 * 1.08 + 1e-6);
  });

  it('reset blows every candle out and reports whether any was lit (requirement 9.8)', () => {
    const { row } = make();
    row.show({ items: items(3), highContrast: false });
    expect(row.reset()).toBe(false);
    row.setLit([1, 0, 2]);
    settle(row);
    expect(row.reset()).toBe(true);
    expect(row.litCount).toBe(0);
    settle(row);
    for (let i = 0; i < 3; i++) expect(flameScale(row, i).y).toBe(0);
    expect(row.reset()).toBe(false);
  });

  it('ignores lit indices that are not a candle of the row', () => {
    const { row } = make();
    row.show({ items: items(3), highContrast: false });
    row.setLit([5, -1, 1.5]);
    expect(row.litCount).toBe(0);
  });

  it('shows a new question with every candle out', () => {
    const { row } = make();
    row.show({ items: items(3), highContrast: false });
    row.setLit([0, 1]);
    settle(row);
    row.show({ items: items(4), highContrast: false });
    expect(row.litCount).toBe(0);
    for (let i = 0; i < 4; i++) expect(flameScale(row, i).y).toBe(0);
  });

  it('draws a flashing candle brighter than white through its instance color, and puts it back (requirement 24.1)', () => {
    const { row } = make();
    row.show({ items: items(3), highContrast: false });
    const rest = new Color();
    row.wax.getColorAt(1, rest);
    expect([rest.r, rest.g, rest.b]).toEqual([1, 1, 1]);
    row.setHitFlash(1, true);
    expect(row.flashingItem).toBe(1);
    const flash = new Color();
    row.wax.getColorAt(1, flash);
    // The mist wax times this goes past white; the neighbours stay at rest.
    expect(flash.r).toBeGreaterThan(WAX_FLASH_BOOST * 0.5);
    expect(Math.min(flash.r, flash.g, flash.b)).toBeGreaterThan(1.5);
    const other = new Color();
    row.wax.getColorAt(0, other);
    expect(other.r).toBe(1);
    row.setHitFlash(1, false);
    expect(row.flashingItem).toBe(-1);
    row.wax.getColorAt(1, rest);
    expect([rest.r, rest.g, rest.b]).toEqual([1, 1, 1]);
    // A candle that is not shown does nothing, and a new question starts with no flash.
    row.setHitFlash(7, true);
    row.setHitFlash(2, true);
    row.show({ items: items(3), highContrast: false });
    expect(row.flashingItem).toBe(-1);
    row.wax.getColorAt(2, rest);
    expect(rest.r).toBe(1);
  });

  it('gives the position of a flame for the smoke puff', () => {
    const { row } = make();
    row.show({ items: items(3), highContrast: false });
    row.placeAt(1, 0.5, -5);
    const out: CandleOrigin = { x: 0, y: 0, z: 0 };
    expect(row.flamePosition(1, out)).toBe(true);
    expect(out.x).toBeCloseTo(1, 5);
    expect(out.z).toBeCloseTo(-5, 5);
    expect(out.y).toBeGreaterThan(0.5 + SHELF_HEIGHT + WAX_HEIGHT);
    expect(row.flamePosition(3, out)).toBe(false);
    expect(row.flamePosition(-1, out)).toBe(false);
  });

  it('keeps the lit state through a redraw of the tags', () => {
    const { row, calls } = make();
    const options = { items: items(3), highContrast: false };
    row.show(options);
    row.setLit([2]);
    settle(row);
    const drawn = calls.length;
    row.refresh(options);
    expect(calls.length).toBeGreaterThan(drawn);
    expect(row.isLit(2)).toBe(true);
    expect(flameScale(row, 2).y).toBeGreaterThan(0.1);
  });

  // **Validates: Requirements 9.3, 9.4**
  it('shows exactly the candles of the puzzle lit list after any sequence of shots', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: MAX_CANDLES }).chain((n) => fc.tuple(fc.constant(n), fc.array(fc.integer({ min: 0, max: n - 1 }), { maxLength: 24 }))),
        ([n, shots]) => {
          const { row } = make();
          row.show({ items: items(n), highContrast: false });
          let puzzle = createOrderPuzzle(n);
          for (const shot of shots) {
            puzzle = shootCandle(puzzle, shot);
            row.setLit(puzzle.lit);
          }
          settle(row);
          for (let i = 0; i < n; i++) {
            const burning = flameScale(row, i).y > 0;
            if (burning !== puzzle.lit.includes(i)) return false;
          }
          return row.litCount === puzzle.lit.length;
        },
      ),
      { numRuns: 60 },
    );
  });
});
