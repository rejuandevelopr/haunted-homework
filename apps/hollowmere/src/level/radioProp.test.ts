import { Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENT_TOKENS } from '../render/atlasRemap';
import { buildRadio, RADIO_DIAL_GLOW, RADIO_PARTS, RADIO_SIZE } from './radioProp';

describe("Mortimer's radio prop", () => {
  it('uses environment palette tokens only', () => {
    for (const part of RADIO_PARTS) expect(ENVIRONMENT_TOKENS, part.token).toContain(part.token);
  });

  it('has a glowing dial that blooms, and nothing else glows', () => {
    const glowing = RADIO_PARTS.filter((part) => part.glow !== undefined && part.glow > 0);
    expect(glowing).toHaveLength(1);
    expect(glowing[0]!.token).toBe('candle');
    expect(glowing[0]!.glow).toBe(RADIO_DIAL_GLOW);
    expect(RADIO_DIAL_GLOW).toBeGreaterThan(1.5);
  });

  it('keeps its body the size of a small table radio', () => {
    const body = RADIO_PARTS[0]!;
    expect(body.size).toEqual([RADIO_SIZE.width, RADIO_SIZE.height, RADIO_SIZE.depth]);
    expect(RADIO_SIZE.width).toBeGreaterThan(0.3);
    expect(RADIO_SIZE.width).toBeLessThan(0.7);
  });

  it('builds one mesh per palette token and glow, at the placement', () => {
    const radio = buildRadio({ x: 1, y: 0.5, z: 2, rotY: 0.7 });
    const looks = new Set(RADIO_PARTS.map((part) => `${part.token}|${part.glow ?? 0}`));
    expect(radio.children).toHaveLength(looks.size);
    // Five draw calls or fewer for the whole radio.
    expect(radio.children.length).toBeLessThanOrEqual(5);
    for (const child of radio.children) expect(child).toBeInstanceOf(Mesh);
    expect(radio.position.toArray()).toEqual([1, 0.5, 2]);
    expect(radio.rotation.y).toBe(0.7);
    expect(radio.scale.x).toBe(1);
    expect(buildRadio({ x: 0, y: 0, z: 0, rotY: 0, scale: 1.5 }).scale.y).toBe(1.5);
  });
});
