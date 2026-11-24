import * as fc from 'fast-check';
import { Color, Matrix4, Vector3, type InstancedBufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { paletteColor } from '../render/palette';
import { HIT_FLASH_TOKEN } from '../rules/hitFeedback';
import { createTargetSet, MAX_TARGETS, nthFromLeft, TargetKind, type TargetSet } from '../rules/hitscan';
import { createMatchPuzzle, resetMatchPuzzle, shootLeft, shootRight, type MatchPair, type MatchPuzzle } from '../rules/matchPuzzle';
import { SIGN_ATLAS_SLOTS, SIGN_SLOTS, signSlotUv, type SignUv } from '../rules/signAtlas';
import { fitSign } from '../rules/signLayout';
import {
  CHAIN_LINK_CAPACITY,
  LEFT_ROW_Y,
  LINKS_PER_CHAIN,
  MAX_SPACING,
  MAX_SPIRIT_PAIRS,
  MAX_SPIRITS,
  MatchSpirits,
  MIN_SPACING,
  RIGHT_ROW_Y,
  SELECT_PULSE,
  linksFor,
  spiritSpacing,
  type SpiritOrigin,
} from './MatchSpirits';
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

const PAIRS: MatchPair[] = [
  { left: '1/2', right: '0.5' },
  { left: '1/4 of <b>8</b>', right: '2' },
  { left: 'Three quarters of the whole pumpkin pie', right: '0.75' },
  { left: '1/5', right: '0.2' },
];

function pairs(n: number): MatchPair[] {
  return Array.from({ length: n }, (_, i) => ({ left: 'L' + String(i + 1), right: 'R' + String(i + 1) }));
}

function make(): { spirits: MatchSpirits; calls: Call[] } {
  const { canvas, calls } = recordingCanvas();
  return { spirits: new MatchSpirits(new SignAtlas(canvas, SIGN_ATLAS_SLOTS)), calls };
}

function decomposed(mesh: { getMatrixAt(i: number, m: Matrix4): void }, i: number): { position: Vector3; scale: Vector3 } {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  const e = m.elements;
  return {
    position: new Vector3(e[12], e[13], e[14]),
    scale: new Vector3(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[4]!, e[5]!, e[6]!), Math.hypot(e[8]!, e[9]!, e[10]!)),
  };
}

function colorOf(spirits: MatchSpirits, i: number): Color {
  const color = new Color();
  spirits.bodies.getColorAt(i, color);
  return color;
}

function sameColor(a: Color, b: Color): boolean {
  return Math.abs(a.r - b.r) < 1e-5 && Math.abs(a.g - b.g) < 1e-5 && Math.abs(a.b - b.b) < 1e-5;
}

function settle(spirits: MatchSpirits): void {
  for (let i = 0; i < 6; i++) spirits.update(0.1);
}

/** Projects the targets to a fake screen: screen x is world x. */
function onScreen(set: TargetSet): void {
  for (let i = 0; i < set.count; i++) {
    set.screenX[i] = set.x[i]!;
    set.onScreen[i] = 1;
  }
}

describe('MatchSpirits', () => {
  it('draws with three meshes whatever the pair count: bodies, labels and one chain mesh of 64 links', () => {
    const { spirits } = make();
    expect(spirits.object.children).toEqual([spirits.bodies, spirits.labels, spirits.chains]);
    expect(spirits.visible).toBe(false);
    expect(spirits.bodies.instanceMatrix.count).toBe(MAX_SPIRITS);
    expect(spirits.labels.instanceMatrix.count).toBe(MAX_SPIRITS);
    expect(spirits.chains.instanceMatrix.count).toBe(CHAIN_LINK_CAPACITY);
    expect(CHAIN_LINK_CAPACITY).toBe(64);
    expect(LINKS_PER_CHAIN * MAX_SPIRIT_PAIRS).toBe(CHAIN_LINK_CAPACITY);
    for (const n of [2, MAX_SPIRIT_PAIRS]) {
      spirits.show({ pairs: pairs(n), highContrast: false });
      expect(spirits.visible).toBe(true);
      expect(spirits.count).toBe(n);
      expect(spirits.bodies.count).toBe(2 * n);
      expect(spirits.labels.count).toBe(2 * n);
      expect(spirits.linkCount).toBe(0);
      expect(spirits.object.children).toHaveLength(3);
    }
    spirits.hide();
    expect(spirits.visible).toBe(false);
    expect(spirits.count).toBe(0);
  });

  it('shares the Answer_Wisp body and uses all 16 slots of a sign atlas', () => {
    const { spirits } = make();
    expect(spirits.bodies.geometry.getAttribute('position').count).toBeGreaterThan(100);
    expect(spirits.atlas.slots).toBe(SIGN_ATLAS_SLOTS);
    expect(MAX_SPIRITS).toBe(SIGN_ATLAS_SLOTS);
    expect(() => new MatchSpirits(new SignAtlas(recordingCanvas().canvas, SIGN_SLOTS))).toThrow(RangeError);
  });

  it('refuses more than 8 pairs, a rightOrder that is no permutation, and hides on an empty list', () => {
    const { spirits } = make();
    expect(() => spirits.show({ pairs: pairs(MAX_SPIRIT_PAIRS + 1), highContrast: false })).toThrow(RangeError);
    expect(() => spirits.show({ pairs: pairs(3), rightOrder: [0, 0, 1], highContrast: false })).toThrow(RangeError);
    expect(() => spirits.show({ pairs: pairs(3), rightOrder: [0, 1], highContrast: false })).toThrow(RangeError);
    expect(() => spirits.show({ pairs: pairs(3), rightOrder: [0, 1, 3], highContrast: false })).toThrow(RangeError);
    spirits.show({ pairs: pairs(3), highContrast: false });
    spirits.show({ pairs: [], highContrast: false });
    expect(spirits.visible).toBe(false);
  });

  it('writes every label text unchanged with fillText only, numbered with its digit key (requirement 9.5)', () => {
    const { spirits, calls } = make();
    const rightOrder = [2, 0, 3, 1];
    spirits.show({ pairs: PAIRS, rightOrder, highContrast: false });
    const texts = calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string);
    const expected: string[] = [];
    const measure = spirits.atlas.measure;
    // 4 pairs: the left spirits are keys 1 to 4, the right spirits keys 5 to 8, each in its own order.
    PAIRS.forEach((pair, i) => expected.push(String(i + 1), ...fitSign(pair.left, measure).lines));
    rightOrder.forEach((j, p) => expected.push(String(PAIRS.length + p + 1), ...fitSign(PAIRS[j]!.right, measure).lines));
    expect(texts).toEqual(expected);
    // Pack text never becomes markup: the angle brackets stay in the string.
    expect(texts.join(' ')).toContain('<b>8</b>');
  });

  it('draws a 6 px border by default and a 14 px border in high contrast', () => {
    const plain = make();
    plain.spirits.show({ pairs: pairs(3), highContrast: false });
    expect(plain.calls.filter((c) => c.name === 'strokeRect').map((c) => c.lineWidth)).toEqual(Array(6).fill(6));
    const contrast = make();
    contrast.spirits.show({ pairs: pairs(3), highContrast: true });
    expect(contrast.calls.filter((c) => c.name === 'strokeRect').map((c) => c.lineWidth)).toEqual(Array(6).fill(14));
  });

  it('points each label at its own atlas slot, including slots 8 to 15, and keeps it narrower than the spacing', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(MAX_SPIRIT_PAIRS), highContrast: false });
    const attribute = spirits.labels.geometry.getAttribute('hlkSignUv') as InstancedBufferAttribute;
    const expected: SignUv = { offsetU: 0, offsetV: 0, scaleU: 0, scaleV: 0 };
    for (let i = 0; i < MAX_SPIRITS; i++) {
      const text = i < MAX_SPIRIT_PAIRS ? 'L' + String(i + 1) : 'R' + String(i - MAX_SPIRIT_PAIRS + 1);
      const layout = fitSign(text, spirits.atlas.measure);
      signSlotUv(i, layout.widthPx, layout.heightPx, expected, SIGN_ATLAS_SLOTS);
      expect(attribute.getX(i)).toBeCloseTo(expected.offsetU, 6);
      expect(attribute.getY(i)).toBeCloseTo(expected.offsetV, 6);
      expect(attribute.getZ(i)).toBeCloseTo(expected.scaleU, 6);
      expect(attribute.getW(i)).toBeCloseTo(expected.scaleV, 6);
      expect(decomposed(spirits.labels, i).scale.x).toBeLessThanOrEqual(MIN_SPACING + 1e-6);
    }
  });

  it('stands the left spirits in the upper row in pack order and the right spirits in the lower row in the given order', () => {
    const { spirits } = make();
    const rightOrder = [2, 0, 3, 1];
    spirits.show({ pairs: PAIRS, rightOrder, highContrast: false });
    spirits.placeAt(2, 0.5, -8);
    const set = createTargetSet();
    spirits.writeTargets(set);
    expect(set.count).toBe(8);
    const spacing = spiritSpacing(4);
    for (let i = 0; i < 4; i++) {
      expect(set.kind[i]).toBe(TargetKind.LeftSpirit);
      expect(set.ref[i]).toBe(i);
      expect(set.x[i]).toBeCloseTo(2 + (i - 1.5) * spacing, 5);
      expect(set.y[i]).toBeGreaterThan(0.5 + LEFT_ROW_Y - 0.3);
      expect(set.z[i]).toBeCloseTo(-8, 5);
    }
    for (let t = 4; t < 8; t++) {
      const pair = set.ref[t]!;
      expect(set.kind[t]).toBe(TargetKind.RightSpirit);
      expect(set.x[t]).toBeCloseTo(2 + (rightOrder.indexOf(pair) - 1.5) * spacing, 5);
      expect(set.y[t]).toBeLessThan(0.5 + RIGHT_ROW_Y + 0.1);
    }
  });

  it('turns the rows with the yaw', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(2), highContrast: false });
    spirits.placeAt(0, 0, 0, Math.PI / 2);
    const set = createTargetSet();
    spirits.writeTargets(set);
    // A row turned a quarter round lies along -Z: spirit 1 is nearest to +Z.
    expect(set.x[0]).toBeCloseTo(0, 5);
    expect(set.z[0]).toBeCloseTo(spiritSpacing(2) / 2, 5);
    expect(set.z[1]).toBeCloseTo(-spiritSpacing(2) / 2, 5);
  });

  it('keeps the hit spheres of neighbours apart and the spacing between its limits', () => {
    for (let n = 1; n <= MAX_SPIRIT_PAIRS; n++) {
      const spacing = spiritSpacing(n);
      expect(spacing).toBeGreaterThanOrEqual(MIN_SPACING);
      expect(spacing).toBeLessThanOrEqual(MAX_SPACING);
    }
    const { spirits } = make();
    spirits.show({ pairs: pairs(MAX_SPIRIT_PAIRS), highContrast: false });
    const set = createTargetSet();
    spirits.writeTargets(set);
    for (let a = 0; a < set.count; a++) {
      for (let b = a + 1; b < set.count; b++) {
        const d = Math.hypot(set.x[a]! - set.x[b]!, set.y[a]! - set.y[b]!, set.z[a]! - set.z[b]!);
        expect(d).toBeGreaterThanOrEqual(set.radius[a]! + set.radius[b]! - 1e-6);
      }
    }
  });

  it('maps digit keys 1 to n to the left spirits and n + 1 to 2n to the right spirits, in every step (requirement 9.9)', () => {
    const { spirits } = make();
    const rightOrder = [3, 1, 0, 2];
    spirits.show({ pairs: PAIRS, rightOrder, highContrast: false });
    spirits.placeAt(0, 0, -6);
    // Whatever the puzzle step, the same key picks the same spirit.
    for (const puzzle of [createMatchPuzzle(4), shootLeft(createMatchPuzzle(4), 2), shootRight(shootLeft(createMatchPuzzle(4), 0), 1)]) {
      spirits.setPuzzle(puzzle);
      const set = createTargetSet();
      spirits.writeTargets(set);
      onScreen(set);
      for (let n = 1; n <= 4; n++) expect(spirits.leftAt(set, nthFromLeft(set, n))).toBe(n - 1);
      for (let n = 5; n <= 8; n++) expect(spirits.rightAt(set, nthFromLeft(set, n))).toBe(rightOrder[n - 5]);
      expect(nthFromLeft(set, 9)).toBe(-1);
    }
  });

  it('keeps the key order even when the screen order of the spirits differs', () => {
    const { spirits } = make();
    spirits.show({ pairs: PAIRS, rightOrder: [3, 1, 0, 2], highContrast: false });
    spirits.placeAt(0, 0, -6);
    const set = createTargetSet();
    spirits.writeTargets(set);
    onScreen(set);
    // Put every right spirit left of every left spirit on screen: the keys do not follow screen x.
    for (let t = 0; t < set.count; t++) set.screenX[t] = set.kind[t] === TargetKind.RightSpirit ? -1 + t * 0.01 : 0.5 + t * 0.01;
    expect(spirits.leftAt(set, nthFromLeft(set, 1))).toBe(0);
    expect(spirits.rightAt(set, nthFromLeft(set, 5))).toBe(3);
  });

  it('shows on each label the digit key of its spirit, left 1 to n, then right n + 1 to 2n', () => {
    const { spirits, calls } = make();
    spirits.show({ pairs: pairs(3), rightOrder: [2, 0, 1], highContrast: false });
    const numbers = calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string).filter((text) => /^\d$/.test(text));
    expect(numbers).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('with more pairs than half the keys, counts the left spirits until one is selected, then the right spirits', () => {
    const { spirits } = make();
    const rightOrder = [4, 2, 0, 3, 1];
    spirits.show({ pairs: pairs(5), rightOrder, highContrast: false });
    spirits.placeAt(0, 0, -6);
    let set = createTargetSet();
    spirits.writeTargets(set);
    onScreen(set);
    for (let n = 1; n <= 5; n++) expect(spirits.leftAt(set, nthFromLeft(set, n))).toBe(n - 1);
    expect(nthFromLeft(set, 6)).toBe(-1);

    spirits.setPuzzle(shootLeft(createMatchPuzzle(5), 2));
    set = createTargetSet();
    spirits.writeTargets(set);
    onScreen(set);
    for (let n = 1; n <= 5; n++) expect(spirits.rightAt(set, nthFromLeft(set, n))).toBe(rightOrder[n - 1]);
    expect(nthFromLeft(set, 6)).toBe(-1);
    // Every spirit stays shootable with the blaster: a left spirit is still a left spirit target.
    expect(spirits.leftAt(set, 0)).toBe(0);
  });

  it('reaches every spirit of an 8 pair question with the digit keys 1 to 8', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(MAX_SPIRIT_PAIRS), highContrast: false });
    let puzzle = createMatchPuzzle(MAX_SPIRIT_PAIRS);
    for (let l = 0; l < MAX_SPIRIT_PAIRS; l++) {
      for (const step of ['left', 'right'] as const) {
        const set = createTargetSet();
        spirits.writeTargets(set);
        onScreen(set);
        const target = nthFromLeft(set, l + 1);
        if (step === 'left') {
          const left = spirits.leftAt(set, target);
          expect(left).toBe(l);
          puzzle = shootLeft(puzzle, left);
        } else {
          const right = spirits.rightAt(set, target);
          expect(right).toBe(l);
          puzzle = shootRight(puzzle, right);
        }
        spirits.setPuzzle(puzzle);
      }
    }
    expect(puzzle.boundRight).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('writes no targets while hidden, stays within the set capacity and ignores other kinds', () => {
    const { spirits } = make();
    const set = createTargetSet();
    spirits.writeTargets(set);
    expect(set.count).toBe(0);
    spirits.show({ pairs: pairs(4), highContrast: false });
    set.count = MAX_TARGETS - 3;
    spirits.writeTargets(set);
    expect(set.count).toBe(MAX_TARGETS);
    set.kind[0] = TargetKind.Wisp;
    set.ref[0] = 1;
    expect(spirits.leftAt(set, 0)).toBe(-1);
    expect(spirits.rightAt(set, 0)).toBe(-1);
    expect(spirits.leftAt(set, -1)).toBe(-1);
    expect(spirits.rightAt(set, MAX_TARGETS)).toBe(-1);
  });

  it('chains a left and a right spirit once bound, and releases the chain when it is shot (requirements 9.6, 9.7)', () => {
    const { spirits } = make();
    spirits.show({ pairs: PAIRS, rightOrder: [1, 0, 3, 2], highContrast: false });
    spirits.placeAt(0, 0, 0);
    expect(spirits.linkCount).toBe(0);
    let puzzle = shootLeft(createMatchPuzzle(4), 0);
    spirits.setPuzzle(puzzle);
    expect(spirits.selectedLeft).toBe(0);
    expect(spirits.linkCount).toBe(0);

    puzzle = shootRight(puzzle, 3);
    spirits.setPuzzle(puzzle);
    settle(spirits);
    expect(spirits.selectedLeft).toBe(-1);
    expect(spirits.rightBoundTo(0)).toBe(3);
    expect(spirits.linkCount).toBeGreaterThanOrEqual(3);
    expect(spirits.linkCount).toBeLessThanOrEqual(LINKS_PER_CHAIN);

    // Every link lies between the left label and the right head, in the chain plane.
    const spacing = spiritSpacing(4);
    const leftX = -1.5 * spacing;
    const rightX = (2 - 1.5) * spacing;
    for (let k = 0; k < spirits.linkCount; k++) {
      const { position } = decomposed(spirits.chains, k);
      expect(position.x).toBeGreaterThanOrEqual(Math.min(leftX, rightX) - 1e-4);
      expect(position.x).toBeLessThanOrEqual(Math.max(leftX, rightX) + 1e-4);
      expect(position.y).toBeLessThan(LEFT_ROW_Y);
      expect(position.y).toBeGreaterThan(RIGHT_ROW_Y);
      expect(position.z).toBeCloseTo(0.1, 5);
    }

    // Shooting the bound left spirit releases the chain at once.
    puzzle = shootLeft(puzzle, 0);
    spirits.setPuzzle(puzzle);
    expect(spirits.rightBoundTo(0)).toBe(-1);
    expect(spirits.linkCount).toBe(0);
  });

  it('grows a new chain from its left spirit over a short time', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(2), highContrast: false });
    spirits.setPuzzle(shootRight(shootLeft(createMatchPuzzle(2), 0), 1));
    const first = spirits.linkCount;
    expect(first).toBeLessThan(linksFor(5));
    settle(spirits);
    expect(spirits.linkCount).toBeGreaterThan(first);
    expect(spirits.linkCount).toBeGreaterThanOrEqual(3);
  });

  it('turns bound spirits slime and returns released ones to mist', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(3), highContrast: false });
    const mist = paletteColor('mist');
    const slime = paletteColor('slime');
    for (let i = 0; i < 6; i++) expect(sameColor(colorOf(spirits, i), mist)).toBe(true);
    let puzzle = shootRight(shootLeft(createMatchPuzzle(3), 1), 2);
    spirits.setPuzzle(puzzle);
    expect(sameColor(colorOf(spirits, 1), slime)).toBe(true);
    expect(sameColor(colorOf(spirits, 3 + 2), slime)).toBe(true);
    expect(sameColor(colorOf(spirits, 0), mist)).toBe(true);
    puzzle = shootRight(puzzle, 2);
    spirits.setPuzzle(puzzle);
    expect(sameColor(colorOf(spirits, 1), mist)).toBe(true);
    expect(sameColor(colorOf(spirits, 3 + 2), mist)).toBe(true);
  });

  it('pulses the selected left spirit, in size and in color, and no other', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(3), highContrast: false });
    spirits.setPuzzle(shootLeft(createMatchPuzzle(3), 1));
    const sizes: number[] = [];
    const colors: Color[] = [];
    for (let i = 0; i < 40; i++) {
      spirits.update(1 / 30);
      sizes.push(decomposed(spirits.bodies, 1).scale.x);
      colors.push(colorOf(spirits, 1));
      expect(decomposed(spirits.bodies, 0).scale.x).toBeCloseTo(1, 6);
      expect(decomposed(spirits.bodies, 3).scale.x).toBeCloseTo(1, 6);
    }
    expect(Math.max(...sizes)).toBeGreaterThan(1 + SELECT_PULSE * 0.9);
    expect(Math.min(...sizes)).toBeLessThan(1 + SELECT_PULSE * 0.1);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(1);
    expect(colors.some((c) => !sameColor(c, colors[0]!))).toBe(true);
    // The pulse stops when the selection is gone.
    spirits.setPuzzle(createMatchPuzzle(3));
    spirits.update(0.05);
    expect(decomposed(spirits.bodies, 1).scale.x).toBeCloseTo(1, 6);
    expect(sameColor(colorOf(spirits, 1), paletteColor('mist'))).toBe(true);
  });

  it('draws a flashing spirit white through its instance color, over the selection pulse, and puts it back (requirement 24.1)', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(3), highContrast: false });
    const mist = paletteColor('mist');
    const flash = paletteColor(HIT_FLASH_TOKEN);
    // A right spirit: instance 3 + 2.
    spirits.setHitFlash(true, 2, true);
    expect(sameColor(colorOf(spirits, 3 + 2), flash)).toBe(true);
    expect(sameColor(colorOf(spirits, 2), mist)).toBe(true);
    spirits.setHitFlash(true, 2, false);
    expect(sameColor(colorOf(spirits, 3 + 2), mist)).toBe(true);

    // A left spirit that the shot selected: the white wins over the pulse while it flashes, then the pulse returns.
    spirits.setPuzzle(shootLeft(createMatchPuzzle(3), 1));
    spirits.setHitFlash(false, 1, true);
    for (let i = 0; i < 10; i++) {
      spirits.update(1 / 30);
      expect(sameColor(colorOf(spirits, 1), flash)).toBe(true);
    }
    spirits.setHitFlash(false, 1, false);
    expect(sameColor(colorOf(spirits, 1), flash)).toBe(false);

    // A spirit that is not shown does nothing, and a new question starts with no flash.
    spirits.setHitFlash(false, 7, true);
    spirits.setHitFlash(true, 0, true);
    spirits.show({ pairs: pairs(3), highContrast: false });
    expect(sameColor(colorOf(spirits, 3), mist)).toBe(true);
  });

  it('does not pulse while time stands still', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(2), highContrast: false });
    spirits.setPuzzle(shootLeft(createMatchPuzzle(2), 0));
    spirits.update(0.2);
    const before = decomposed(spirits.bodies, 0).scale.x;
    spirits.update(0);
    expect(decomposed(spirits.bodies, 0).scale.x).toBe(before);
  });

  it('reset releases every chain and the selection and says whether there was anything to clear (requirement 9.8)', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(3), highContrast: false });
    expect(spirits.reset()).toBe(false);
    let puzzle = shootRight(shootLeft(createMatchPuzzle(3), 0), 0);
    puzzle = shootLeft(puzzle, 2);
    spirits.setPuzzle(puzzle);
    settle(spirits);
    expect(spirits.reset()).toBe(true);
    expect(spirits.linkCount).toBe(0);
    expect(spirits.selectedLeft).toBe(-1);
    expect(spirits.reset()).toBe(false);
    spirits.setPuzzle(resetMatchPuzzle(puzzle));
    expect(spirits.linkCount).toBe(0);
  });

  it('ignores a puzzle state of another size and shows a new question with nothing bound', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(3), highContrast: false });
    spirits.setPuzzle(shootLeft(createMatchPuzzle(5), 1));
    expect(spirits.selectedLeft).toBe(-1);
    spirits.setPuzzle(shootRight(shootLeft(createMatchPuzzle(3), 1), 1));
    settle(spirits);
    expect(spirits.linkCount).toBeGreaterThan(0);
    spirits.show({ pairs: pairs(4), highContrast: false });
    expect(spirits.linkCount).toBe(0);
    expect(spirits.rightBoundTo(1)).toBe(-1);
  });

  it('gives the position of a spirit for a burst', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(3), rightOrder: [2, 1, 0], highContrast: false });
    spirits.placeAt(1, 0.5, -5);
    const out: SpiritOrigin = { x: 0, y: 0, z: 0 };
    const spacing = spiritSpacing(3);
    expect(spirits.spiritPosition('left', 0, out)).toBe(true);
    expect(out.x).toBeCloseTo(1 - spacing, 5);
    expect(out.y).toBeGreaterThan(0.5 + LEFT_ROW_Y - 0.2);
    expect(out.z).toBeCloseTo(-5, 5);
    // Right spirit of pair 0 stands at the last position.
    expect(spirits.spiritPosition('right', 0, out)).toBe(true);
    expect(out.x).toBeCloseTo(1 + spacing, 5);
    expect(spirits.spiritPosition('right', 3, out)).toBe(false);
    expect(spirits.spiritPosition('left', -1, out)).toBe(false);
  });

  it('keeps the puzzle state through a redraw of the labels', () => {
    const { spirits, calls } = make();
    const options = { pairs: pairs(3), highContrast: false };
    spirits.show(options);
    spirits.setPuzzle(shootLeft(shootRight(shootLeft(createMatchPuzzle(3), 0), 1), 2));
    settle(spirits);
    const links = spirits.linkCount;
    const drawn = calls.length;
    spirits.refresh(options);
    expect(calls.length).toBeGreaterThan(drawn);
    expect(spirits.selectedLeft).toBe(2);
    expect(spirits.rightBoundTo(0)).toBe(1);
    expect(spirits.linkCount).toBe(links);
  });

  it('never needs more than 64 links, even with eight chains of the longest span', () => {
    const { spirits } = make();
    spirits.show({ pairs: pairs(MAX_SPIRIT_PAIRS), rightOrder: [7, 6, 5, 4, 3, 2, 1, 0], highContrast: false });
    let puzzle = createMatchPuzzle(MAX_SPIRIT_PAIRS);
    for (let i = 0; i < MAX_SPIRIT_PAIRS; i++) puzzle = shootRight(shootLeft(puzzle, i), i);
    spirits.setPuzzle(puzzle);
    settle(spirits);
    expect(spirits.linkCount).toBeLessThanOrEqual(CHAIN_LINK_CAPACITY);
    expect(spirits.linkCount).toBeGreaterThanOrEqual(MAX_SPIRIT_PAIRS * 3);
    expect(linksFor(1000)).toBe(LINKS_PER_CHAIN);
    expect(linksFor(0)).toBe(3);
  });

  // **Validates: Requirements 9.6, 9.7**
  it('shows exactly the chains and the selection of the puzzle after any sequence of shots', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: MAX_SPIRIT_PAIRS }).chain((n) =>
          fc.tuple(
            fc.constant(n),
            fc.array(fc.tuple(fc.boolean(), fc.integer({ min: 0, max: n - 1 })), { maxLength: 30 }),
          ),
        ),
        ([n, shots]) => {
          const { spirits } = make();
          spirits.show({ pairs: pairs(n), highContrast: false });
          let puzzle: MatchPuzzle = createMatchPuzzle(n);
          for (const [isLeft, index] of shots) {
            puzzle = isLeft ? shootLeft(puzzle, index) : shootRight(puzzle, index);
            spirits.setPuzzle(puzzle);
          }
          settle(spirits);
          const bound = puzzle.boundRight.filter((r) => r !== null).length;
          if (spirits.selectedLeft !== (puzzle.selectedLeft ?? -1)) return false;
          for (let l = 0; l < n; l++) if (spirits.rightBoundTo(l) !== (puzzle.boundRight[l] ?? -1)) return false;
          if (spirits.linkCount > CHAIN_LINK_CAPACITY) return false;
          return bound === 0 ? spirits.linkCount === 0 : spirits.linkCount >= bound * 3;
        },
      ),
      { numRuns: 60 },
    );
  });
});
