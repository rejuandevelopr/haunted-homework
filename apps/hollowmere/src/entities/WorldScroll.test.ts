import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { PALETTE } from '../render/palette';
import { SCROLL_TAG_TEXT } from '../rules/worldScroll';
import { WorldScroll, type ScrollCanvas, type ScrollContext2D } from './WorldScroll';

interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly fillStyle: unknown;
}

/** A 2D canvas stand in: records every call, measures text at 0.45 of the font size per character. */
function recordingCanvas(): { canvas: ScrollCanvas; calls: Call[] } {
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
      const size = Number.parseFloat(String(this.font).replace(/^\d+\s+/, ''));
      return { width: text.length * size * 0.45 };
    },
  } as Record<string, unknown> & { fillStyle: unknown };
  for (const name of ['clearRect', 'fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fillText']) {
    ctx[name] = (...args: unknown[]) => {
      calls.push({ name, args, fillStyle: ctx.fillStyle });
    };
  }
  const canvas: ScrollCanvas = { width: 0, height: 0, getContext: () => ctx as unknown as ScrollContext2D };
  return { canvas, calls };
}

function make(): { scroll: WorldScroll; calls: Call[]; camera: PerspectiveCamera } {
  const { canvas, calls } = recordingCanvas();
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1.6, 18);
  return { scroll: new WorldScroll(camera, canvas), calls, camera };
}

const texts = (calls: readonly Call[]): string[] => calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string);

describe('WorldScroll', () => {
  it('is one hidden mesh with one texture until a question is shown', () => {
    const { scroll } = make();
    expect(scroll.mesh.visible).toBe(false);
    expect(scroll.mesh.material.map).toBe(scroll.texture);
    expect(scroll.mesh.material.fog).toBe(false);
    expect(scroll.mesh.children).toHaveLength(0);
    expect(scroll.prompt).toBeNull();
  });

  it('writes the prompt with fillText only, unchanged, in ink on bone parchment (requirements 3.6, 6.5)', () => {
    const { scroll, calls } = make();
    const prompt = 'What is <b>1/2</b> of 8 & <img src=x>?';
    const version = scroll.texture.version;
    scroll.show(prompt, false);
    expect(scroll.mesh.visible).toBe(true);
    expect(scroll.prompt).toBe(prompt);
    expect(texts(calls).join(' ')).toBe(prompt);
    expect(calls.filter((c) => c.name === 'fillText').every((c) => c.fillStyle === PALETTE.ink)).toBe(true);
    expect(calls.find((c) => c.name === 'fillRect')?.fillStyle).toBe(PALETTE.bone);
    expect(scroll.texture.version).toBeGreaterThan(version);
  });

  it('draws the REMATCH tag only on a comeback (requirement 7.7)', () => {
    const { scroll, calls } = make();
    scroll.show('Which is bigger than 2/3?', true);
    expect(scroll.rematch).toBe(true);
    expect(texts(calls)).toContain(SCROLL_TAG_TEXT);
    calls.length = 0;
    scroll.show('Which is bigger than 2/3?', false);
    expect(scroll.rematch).toBe(false);
    expect(texts(calls)).not.toContain(SCROLL_TAG_TEXT);
  });

  it('redraws only when the prompt or the tag changes', () => {
    const { scroll, calls } = make();
    scroll.show('Same prompt', false);
    const draws = calls.filter((c) => c.name === 'clearRect').length;
    const version = scroll.texture.version;
    scroll.hide();
    scroll.show('Same prompt', false);
    expect(calls.filter((c) => c.name === 'clearRect').length).toBe(draws);
    expect(scroll.texture.version).toBe(version);
    expect(scroll.mesh.visible).toBe(true);
    scroll.show('Another prompt', false);
    expect(calls.filter((c) => c.name === 'clearRect').length).toBe(draws + 1);
  });

  it('sits at its anchor and turns to face the camera around the Y axis', () => {
    const { scroll, camera } = make();
    scroll.placeAt(0, 5.6, 4);
    expect(scroll.mesh.position.toArray()).toEqual([0, 5.6, 4]);
    camera.position.set(3, 1.6, 10);
    scroll.update();
    const normal = new Vector3(0, 0, 1).applyEuler(scroll.mesh.rotation);
    const toCamera = new Vector3(3, 0, 6).normalize();
    expect(normal.y).toBeCloseTo(0, 9);
    expect(normal.dot(toCamera)).toBeGreaterThan(0.999);
  });
});
