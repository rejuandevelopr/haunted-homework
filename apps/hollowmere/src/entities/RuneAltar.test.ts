import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../render/palette';
import {
  KEYPAD_CANVAS_PX,
  KEYPAD_SIZE_METERS,
  KEY_LIT_SECONDS,
  RUNE_KEYS,
  RUNE_KEY_RECTS,
  RuneAltar,
  SLATE_CANVAS_HEIGHT_PX,
  SLATE_CANVAS_WIDTH_PX,
  runeKeyIndex,
  type RuneCanvas,
  type RuneContext2D,
} from './RuneAltar';

interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly fillStyle: unknown;
}

/** A 2D canvas stand in: records every call, measures text at 0.45 of the font size per character. */
function recordingCanvas(): { canvas: RuneCanvas; calls: Call[] } {
  const calls: Call[] = [];
  const ctx = {
    fillStyle: '' as unknown,
    strokeStyle: '' as unknown,
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '10px serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    measureText(text: string) {
      const size = Number.parseFloat(/(\d+)px/.exec(String(this.font))?.[1] ?? '10');
      return { width: text.length * size * 0.45 };
    },
  } as Record<string, unknown> & { fillStyle: unknown };
  for (const name of ['clearRect', 'fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fillText']) {
    ctx[name] = (...args: unknown[]) => {
      calls.push({ name, args, fillStyle: ctx.fillStyle });
    };
  }
  const canvas: RuneCanvas = { width: 0, height: 0, getContext: () => ctx as unknown as RuneContext2D };
  return { canvas, calls };
}

function make() {
  const keypad = recordingCanvas();
  const slate = recordingCanvas();
  const altar = new RuneAltar(keypad.canvas, slate.canvas);
  return { altar, keypad, slate };
}

const fillTexts = (calls: readonly Call[]): string[] => calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string);

describe('rune keypad layout', () => {
  it('has the 14 rune keys: 0 to 9, "/", ".", space and enter', () => {
    expect(RUNE_KEYS.map((k) => k.key).sort()).toEqual([' ', '.', '/', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'Enter'].sort());
    expect(RUNE_KEYS).toHaveLength(14);
  });

  it('keeps every key on the canvas without overlap', () => {
    for (const r of RUNE_KEY_RECTS) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(KEYPAD_CANVAS_PX);
      expect(r.y + r.height).toBeLessThanOrEqual(KEYPAD_CANVAS_PX);
    }
    for (let i = 0; i < RUNE_KEY_RECTS.length; i++) {
      for (let j = i + 1; j < RUNE_KEY_RECTS.length; j++) {
        const a = RUNE_KEY_RECTS[i]!;
        const b = RUNE_KEY_RECTS[j]!;
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${RUNE_KEYS[i]!.key} and ${RUNE_KEYS[j]!.key}`).toBe(true);
      }
    }
  });

  it('maps keyboard keys to rune keys, and ignores Backspace and letters', () => {
    expect(runeKeyIndex('7')).toBe(0);
    expect(RUNE_KEYS[runeKeyIndex('Enter')]!.key).toBe('Enter');
    expect(RUNE_KEYS[runeKeyIndex(' ')]!.key).toBe(' ');
    expect(runeKeyIndex('Backspace')).toBe(-1);
    expect(runeKeyIndex('a')).toBe(-1);
  });
});

describe('RuneAltar', () => {
  it('is three meshes (body, keypad face, slate), hidden, with canvases of the planned sizes', () => {
    const { altar } = make();
    expect(altar.visible).toBe(false);
    expect(altar.portable).toBe(true);
    let meshes = 0;
    altar.object.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh) meshes += 1;
    });
    expect(meshes).toBe(3);
    expect(altar.keypad.material.map).toBe(altar.keypadTexture);
    expect(altar.slate.material.map).toBe(altar.slateTexture);
    expect(altar.slateTexture.image).toMatchObject({ width: SLATE_CANVAS_WIDTH_PX, height: SLATE_CANVAS_HEIGHT_PX });
    expect(altar.keypadTexture.image).toMatchObject({ width: KEYPAD_CANVAS_PX, height: KEYPAD_CANVAS_PX });
  });

  it('keeps the portable body behind the keypad face, so no key (the 0 and ENTER row included) is hidden', () => {
    const { altar } = make();
    altar.object.updateMatrixWorld(true);
    const half = KEYPAD_SIZE_METERS / 2;
    const position = altar.body.geometry.getAttribute('position');
    const point = new Vector3();
    for (let i = 0; i < position.count; i++) {
      altar.keypad.worldToLocal(point.fromBufferAttribute(position, i).applyMatrix4(altar.body.matrixWorld));
      const inFront = point.z > 0.01 && Math.abs(point.x) <= half + 1e-4 && Math.abs(point.y) <= half;
      expect(inFront, 'body vertex ' + String(i) + ' stands in front of the keypad face').toBe(false);
    }
  });

  it('draws all 14 runes on the keypad face', () => {
    const { keypad } = make();
    const texts = fillTexts(keypad.calls);
    for (const label of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '/', 'ENTER']) expect(texts).toContain(label);
    // The dot and the space are drawn as shapes, not text.
    expect(keypad.calls.filter((c) => c.name === 'lineTo').length).toBe(3);
  });

  it('writes the typed text unchanged with fillText, spaces included (requirement 9.2)', () => {
    const { altar, slate } = make();
    const version = altar.slateTexture.version;
    altar.setText(' 1 1/2 ');
    expect(altar.text).toBe(' 1 1/2 ');
    expect(fillTexts(slate.calls).at(-1)).toBe(' 1 1/2 ');
    expect(altar.slateTexture.version).toBeGreaterThan(version);
    altar.setText('<b>3/4</b>');
    expect(fillTexts(slate.calls).at(-1)).toBe('<b>3/4</b>');
  });

  it('redraws the slate only when the text changes', () => {
    const { altar, slate } = make();
    altar.setText('3/4');
    const draws = slate.calls.filter((c) => c.name === 'clearRect').length;
    const version = altar.slateTexture.version;
    altar.setText('3/4');
    expect(slate.calls.filter((c) => c.name === 'clearRect').length).toBe(draws);
    expect(altar.slateTexture.version).toBe(version);
    altar.setText('');
    expect(slate.calls.filter((c) => c.name === 'clearRect').length).toBe(draws + 1);
  });

  it('lights a typed key in pumpkin and puts it out after the lit time, drawing nothing in between', () => {
    const { altar, keypad } = make();
    expect(altar.press('Backspace')).toBe(false);
    expect(altar.litKey).toBe(-1);
    expect(altar.press('5')).toBe(true);
    expect(altar.litKey).toBe(runeKeyIndex('5'));
    const rect = RUNE_KEY_RECTS[runeKeyIndex('5')]!;
    const fill = keypad.calls.filter((c) => c.name === 'fillRect' && c.args[0] === rect.x && c.args[1] === rect.y);
    expect(fill.at(-1)?.fillStyle).toBe(PALETTE.pumpkin);

    const draws = keypad.calls.filter((c) => c.name === 'clearRect').length;
    altar.update(KEY_LIT_SECONDS / 3);
    expect(altar.litKey).toBe(runeKeyIndex('5'));
    expect(keypad.calls.filter((c) => c.name === 'clearRect').length).toBe(draws);
    altar.update(KEY_LIT_SECONDS);
    expect(altar.litKey).toBe(-1);
    expect(keypad.calls.filter((c) => c.name === 'clearRect').length).toBe(draws + 1);
  });

  it('clear empties the slate and puts the key out', () => {
    const { altar } = make();
    altar.setText('12');
    altar.press('Enter');
    altar.clear();
    expect(altar.text).toBe('');
    expect(altar.litKey).toBe(-1);
  });

  it('can hide the portable body but keep the keypad face and slate (the Crypt altar is in the layout)', () => {
    const { altar } = make();
    altar.show();
    altar.setPortable(false);
    expect(altar.visible).toBe(true);
    expect(altar.body.visible).toBe(false);
    expect(altar.keypad.visible).toBe(true);
    altar.placeAt(1.2, 0, -6, Math.PI);
    expect(altar.object.position.toArray()).toEqual([1.2, 0, -6]);
    expect(altar.object.rotation.y).toBeCloseTo(Math.PI, 9);
  });
});
