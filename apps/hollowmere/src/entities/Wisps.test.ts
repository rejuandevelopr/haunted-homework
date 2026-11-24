import { describe, expect, it } from 'vitest';
import { answerMarker } from '@hlk/kit';
import { Matrix4, PerspectiveCamera, Quaternion, Vector3, type InstancedBufferAttribute } from 'three';
import { SPAWN, STREET_WISP_AREA } from '../level/street.layout';
import { paletteColor } from '../render/palette';
import { HIT_FLASH_TOKEN } from '../rules/hitFeedback';
import { createTargetSet, TargetKind } from '../rules/hitscan';
import { signSlotUv, type SignUv } from '../rules/signAtlas';
import { fitSign } from '../rules/signLayout';
import type { WispArea } from '../rules/wispPath';
import { SignAtlas, type SignCanvas, type SignContext2D } from './SignAtlas';
import { MAX_ANSWER_WISPS, WISP_BODY_CAPACITY, WISP_SIGN_CAPACITY, Wisps } from './Wisps';

/** One recorded canvas call, with the line width and fill style it was made with. */
interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly lineWidth: number;
  readonly fillStyle: unknown;
}

/**
 * A 2D canvas stand in for the node test environment. It records every drawing call and measures
 * text like a monospace font (0.6 of the font size per character), so `fitSign` gets real widths.
 */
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
  const canvas: SignCanvas = {
    width: 0,
    height: 0,
    getContext: () => ctx as unknown as SignContext2D,
  };
  return { canvas, calls };
}

const AREA: WispArea = { x: 0, z: -8, halfWidth: 4, halfDepth: 1, y: 1.5 };
const OPTIONS = ['1/2', '2/4 of a <b>pie</b>', 'Three quarters of the whole pumpkin pie', '5/8'];

function make(): { wisps: Wisps; calls: Call[]; camera: PerspectiveCamera } {
  const { canvas, calls } = recordingCanvas();
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  const wisps = new Wisps(camera, new SignAtlas(canvas));
  return { wisps, calls, camera };
}

function showFour(wisps: Wisps, highContrast = false): void {
  wisps.show({ options: OPTIONS, seed: 42, area: AREA, maxSpeed: 1.2, highContrast });
}

describe('Wisps', () => {
  it('draws every wisp with one body mesh and one sign mesh, for 1 or 5 wisps (requirement 6.6)', () => {
    const { wisps } = make();
    expect(wisps.object.children).toEqual([wisps.bodies, wisps.signs]);
    expect(wisps.bodies.instanceMatrix.count).toBe(WISP_BODY_CAPACITY);
    expect(wisps.signs.instanceMatrix.count).toBe(WISP_SIGN_CAPACITY);
    expect(wisps.bodies.visible).toBe(false);
    const texture = wisps.signs.material.map;
    for (const n of [1, MAX_ANSWER_WISPS]) {
      wisps.show({ options: Array.from({ length: n }, (_, i) => String(i)), seed: 1, area: AREA, maxSpeed: 1.2, highContrast: false });
      expect(wisps.count).toBe(n);
      expect(wisps.bodies.count).toBe(n);
      expect(wisps.signs.count).toBe(n);
      expect(wisps.object.children).toEqual([wisps.bodies, wisps.signs]);
      expect(wisps.signs.material.map).toBe(texture);
    }
  });

  it('writes the option text with fillText only, unchanged, next to the kit marker (requirement 6.2)', () => {
    const { wisps, calls } = make();
    showFour(wisps);
    const texts = calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string);
    // Each option's lines, in order, joined with a space, give the option text back.
    let index = 0;
    for (const option of OPTIONS) {
      const lines = fitSign(option, wisps.atlas.measure).lines.length;
      expect(texts.slice(index, index + lines).join(' ')).toBe(option);
      index += lines;
    }
    expect(index).toBe(texts.length);
    // Option 0 is a circle (an arc), options 1 to 3 are polygons with 4, 3 and 4 corners.
    expect(OPTIONS.map((_, i) => answerMarker(i))).toEqual(['circle', 'square', 'triangle', 'diamond']);
    expect(calls.filter((c) => c.name === 'arc')).toHaveLength(1);
    expect(calls.filter((c) => c.name === 'lineTo')).toHaveLength(3 + 2 + 3);
  });

  it('draws a 6 px border by default and a 14 px border in high contrast (requirement 6.4)', () => {
    const plain = make();
    showFour(plain.wisps, false);
    expect(plain.calls.filter((c) => c.name === 'strokeRect').map((c) => c.lineWidth)).toEqual([6, 6, 6, 6]);
    const contrast = make();
    showFour(contrast.wisps, true);
    expect(contrast.calls.filter((c) => c.name === 'strokeRect').map((c) => c.lineWidth)).toEqual([14, 14, 14, 14]);
  });

  it('points each sign instance at its own atlas slot', () => {
    const { wisps } = make();
    showFour(wisps);
    const attribute = wisps.signs.geometry.getAttribute('hlkSignUv') as InstancedBufferAttribute;
    const expected: SignUv = { offsetU: 0, offsetV: 0, scaleU: 0, scaleV: 0 };
    OPTIONS.forEach((option, i) => {
      const layout = fitSign(option, wisps.atlas.measure);
      signSlotUv(i, layout.widthPx, layout.heightPx, expected);
      expect(attribute.getX(i)).toBeCloseTo(expected.offsetU, 6);
      expect(attribute.getY(i)).toBeCloseTo(expected.offsetV, 6);
      expect(attribute.getZ(i)).toBeCloseTo(expected.scaleU, 6);
      expect(attribute.getW(i)).toBeCloseTo(expected.scaleV, 6);
    });
  });

  it('turns every sign to face the camera around the Y axis', () => {
    const { wisps, camera } = make();
    showFour(wisps);
    camera.position.set(3, 1.6, 2);
    wisps.update(0.5);
    const matrix = new Matrix4();
    const position = new Vector3();
    const rotation = new Quaternion();
    const scale = new Vector3();
    for (let i = 0; i < OPTIONS.length; i++) {
      wisps.signs.getMatrixAt(i, matrix);
      matrix.decompose(position, rotation, scale);
      const normal = new Vector3(0, 0, 1).applyQuaternion(rotation);
      const toCamera = new Vector3(camera.position.x - position.x, 0, camera.position.z - position.z).normalize();
      expect(normal.y).toBeCloseTo(0, 6);
      expect(normal.dot(toCamera)).toBeGreaterThan(0.99);
    }
  });

  it('writes a body and a sign sphere per wisp; only the body counts for the digit keys', () => {
    const { wisps } = make();
    showFour(wisps);
    const set = createTargetSet();
    set.count = 1; // something else wrote first
    set.kind[0] = TargetKind.Skeleton;
    wisps.writeTargets(set);
    expect(set.count).toBe(1 + 2 * OPTIONS.length);
    for (let i = 0; i < OPTIONS.length; i++) {
      const body = 1 + 2 * i;
      expect(set.kind[body]).toBe(TargetKind.Wisp);
      expect(set.kind[body + 1]).toBe(TargetKind.Wisp);
      expect(set.ref[body]).toBe(i);
      expect(set.ref[body + 1]).toBe(i);
      expect(set.answerTarget[body]).toBe(1);
      expect(set.answerTarget[body + 1]).toBe(0);
      expect(set.y[body + 1]).toBeLessThan(set.y[body]!);
      expect(wisps.optionAt(set, body + 1)).toBe(i);
    }
    expect(wisps.optionAt(set, 0)).toBe(-1);
    expect(wisps.optionAt(set, -1)).toBe(-1);
  });

  it('keeps the wisps until they are hidden: no timer removes them (requirement 6.7)', () => {
    const { wisps } = make();
    showFour(wisps);
    const set = createTargetSet();
    wisps.writeTargets(set);
    const startX = set.x[0];
    for (let i = 0; i < 600; i++) wisps.update(1);
    expect(wisps.count).toBe(OPTIONS.length);
    set.count = 0;
    wisps.writeTargets(set);
    expect(set.count).toBe(2 * OPTIONS.length);
    expect(set.x[0]).not.toBe(startX);
    wisps.hide();
    expect(wisps.count).toBe(0);
    expect(wisps.bodies.visible).toBe(false);
    set.count = 0;
    wisps.writeTargets(set);
    expect(set.count).toBe(0);
    expect(wisps.optionAt(set, 0)).toBe(-1);
  });

  it('keeps five wide signs in the street wisp area apart from the spawn view, in two rows', () => {
    const { wisps, camera } = make();
    camera.position.set(...SPAWN);
    const options = [
      'Three quarters of the whole pie',
      'Two thirds of the whole pie',
      'Five eighths of the whole pie',
      'One half of the whole pie',
      'Seven twelfths of the whole pie',
    ];
    wisps.show({ options, seed: 9, area: STREET_WISP_AREA, maxSpeed: 1.2, highContrast: false });
    expect(wisps.rows).toBe(2);
    const matrix = new Matrix4();
    const position = new Vector3();
    const rotation = new Quaternion();
    const scale = new Vector3();
    for (let frame = 0; frame < 120; frame++) {
      wisps.update(0.25);
      const boxes = options.map((_, i) => {
        wisps.signs.getMatrixAt(i, matrix);
        matrix.decompose(position, rotation, scale);
        return { x: position.x, y: position.y, w: scale.x, h: scale.y };
      });
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          const apartX = Math.abs(a.x - b.x) >= (a.w + b.w) / 2;
          const apartY = Math.abs(a.y - b.y) >= (a.h + b.h) / 2;
          expect(apartX || apartY, `signs ${i} and ${j} at frame ${frame}`).toBe(true);
        }
      }
    }
  });

  it('a correct shot removes the shot wisp, fades the others away and ends the targets (requirement 7.2)', () => {
    const { wisps } = make();
    showFour(wisps);
    wisps.update(0.1);
    const set = createTargetSet();
    wisps.writeTargets(set);
    const bodyOf2 = 2 * 2;
    const out = { x: 0, y: 0, z: 0 };
    expect(wisps.resolveCorrect(2, out)).toBe(true);
    expect(out.x).toBeCloseTo(set.x[bodyOf2]!, 6);
    expect(out.y).toBeCloseTo(set.y[bodyOf2]!, 6);
    expect(out.z).toBeCloseTo(set.z[bodyOf2]!, 6);
    // The question is answered: no second shot, no targets.
    expect(wisps.resolveCorrect(1, out)).toBe(false);
    expect(wisps.resolveWrong(1, out)).toBe(false);
    set.count = 0;
    wisps.writeTargets(set);
    expect(set.count).toBe(0);

    const matrix = new Matrix4();
    const scaleOf = (i: number): number => {
      wisps.bodies.getMatrixAt(i, matrix);
      return new Vector3().setFromMatrixScale(matrix).x;
    };
    wisps.update(0.15);
    expect(scaleOf(2)).toBe(0);
    expect(scaleOf(0)).toBeGreaterThan(0);
    expect(scaleOf(0)).toBeLessThan(1);
    wisps.update(0.2);
    for (const i of [0, 1, 3]) expect(scaleOf(i)).toBe(0);
  });

  it('a wrong shot turns the wisp red and splits it into two that slide apart (requirement 8.1)', () => {
    const { wisps, camera } = make();
    camera.position.set(0, 1.6, 0);
    showFour(wisps);
    wisps.update(0.1);
    const out = { x: 0, y: 0, z: 0 };
    expect(wisps.resolveWrong(1, out)).toBe(true);
    expect(wisps.bodies.count).toBe(OPTIONS.length + 1);
    // Two red instances (the shot wisp and its twin), the others stay slime.
    const colors = wisps.bodies.instanceColor!;
    expect(colors.getX(1)).toBeGreaterThan(colors.getZ(1));
    expect(colors.getX(OPTIONS.length)).toBe(colors.getX(1));
    expect(colors.getY(0)).toBeGreaterThan(colors.getX(0));

    const position = new Vector3();
    const matrix = new Matrix4();
    const distanceApart = (): number => {
      wisps.bodies.getMatrixAt(1, matrix);
      position.setFromMatrixPosition(matrix);
      const a = position.clone();
      wisps.bodies.getMatrixAt(OPTIONS.length, matrix);
      position.setFromMatrixPosition(matrix);
      return a.distanceTo(position);
    };
    wisps.update(0);
    expect(distanceApart()).toBeCloseTo(0, 5);
    wisps.update(0.5);
    expect(distanceApart()).toBeGreaterThan(0.5);
    // The next question starts from slime again.
    showFour(wisps);
    expect(wisps.bodies.count).toBe(OPTIONS.length);
    expect(colors.getY(1)).toBeGreaterThan(colors.getX(1));
    expect(wisps.resolveWrong(9, out)).toBe(false);
  });

  it('draws a flashing wisp white through its instance color and puts it back to slime (requirement 24.1)', () => {
    const { wisps } = make();
    showFour(wisps);
    const colors = wisps.bodies.instanceColor!;
    const slime = paletteColor('slime');
    const flash = paletteColor(HIT_FLASH_TOKEN);
    expect(colors.getX(2)).toBeCloseTo(slime.r, 6);
    wisps.setHitFlash(2, true);
    expect(colors.getX(2)).toBeCloseTo(flash.r, 5);
    expect(colors.getY(2)).toBeCloseTo(flash.g, 5);
    expect(colors.getZ(2)).toBeCloseTo(flash.b, 5);
    // The other wisps keep their color.
    expect(colors.getX(1)).toBeCloseTo(slime.r, 6);
    wisps.setHitFlash(2, false);
    expect(colors.getX(2)).toBeCloseTo(slime.r, 5);
    expect(colors.getY(2)).toBeCloseTo(slime.g, 5);
    expect(colors.getZ(2)).toBeCloseTo(slime.b, 5);
    // A wisp that is not shown does nothing.
    wisps.setHitFlash(9, true);
    wisps.setHitFlash(-1, true);
    expect(colors.getX(9)).toBeCloseTo(slime.r, 6);
  });

  it('keeps the correct wisp on screen while it flashes, then the burst has it (requirements 7.2, 24.1)', () => {
    const { wisps } = make();
    showFour(wisps);
    wisps.update(0.1);
    const out = { x: 0, y: 0, z: 0 };
    expect(wisps.resolveCorrect(2, out)).toBe(true);
    wisps.setHitFlash(2, true);
    const matrix = new Matrix4();
    const scaleOf = (i: number): number => {
      wisps.bodies.getMatrixAt(i, matrix);
      return new Vector3().setFromMatrixScale(matrix).x;
    };
    wisps.update(0.05);
    expect(scaleOf(2)).toBeCloseTo(1, 5);
    wisps.setHitFlash(2, false);
    wisps.update(0.05);
    expect(scaleOf(2)).toBe(0);
  });

  it('a flashing wrong wisp goes back to red, not slime, when the flash ends (requirements 8.1, 24.1)', () => {
    const { wisps } = make();
    showFour(wisps);
    const out = { x: 0, y: 0, z: 0 };
    expect(wisps.resolveWrong(1, out)).toBe(true);
    wisps.setHitFlash(1, true);
    const colors = wisps.bodies.instanceColor!;
    const flash = paletteColor(HIT_FLASH_TOKEN);
    expect(colors.getY(1)).toBeCloseTo(flash.g, 5);
    wisps.setHitFlash(1, false);
    const red = paletteColor('blood-candy');
    expect(colors.getX(1)).toBeCloseTo(red.r, 5);
    expect(colors.getY(1)).toBeCloseTo(red.g, 5);
    // The next question starts from slime again, with no flash left over.
    wisps.setHitFlash(2, true);
    showFour(wisps);
    expect(colors.getX(2)).toBeCloseTo(paletteColor('slime').r, 5);
  });

  it('rejects more options than a multiple choice question can have', () => {
    const { wisps } = make();
    const options = Array.from({ length: MAX_ANSWER_WISPS + 1 }, (_, i) => String(i));
    expect(() => wisps.show({ options, seed: 1, area: AREA, maxSpeed: 1, highContrast: false })).toThrow(RangeError);
  });
});
