import { describe, expect, it } from 'vitest';
import type { InstancedBufferAttribute } from 'three';
import { CORRECT_BURST_SPRITES, SMOKE_PUFF_SPRITES, VFX_CAPACITY, Vfx, WRONG_PUFF_SPRITES } from './Vfx';

function make(): { vfx: Vfx; posSize: InstancedBufferAttribute } {
  const vfx = new Vfx();
  const posSize = vfx.object.geometry.getAttribute('aPosSize') as InstancedBufferAttribute;
  return { vfx, posSize };
}

describe('Vfx pool', () => {
  it('is one instanced draw with a fixed pool of 256 sprites (requirements 7.2, 19.5)', () => {
    const { vfx, posSize } = make();
    expect(VFX_CAPACITY).toBe(256);
    expect(posSize.count).toBe(VFX_CAPACITY);
    expect(vfx.object.geometry.getAttribute('aColor').count).toBe(VFX_CAPACITY);
    expect(vfx.object.geometry.instanceCount).toBe(0);
    expect(vfx.activeCount).toBe(0);
  });

  it('a correct burst takes its sprites, flies them, and frees every one when they expire', () => {
    const { vfx } = make();
    vfx.burstCorrect(1, 1.5, -4);
    expect(vfx.activeCount).toBe(CORRECT_BURST_SPRITES);
    expect(vfx.object.geometry.instanceCount).toBe(CORRECT_BURST_SPRITES);
    for (let i = 0; i < 40; i++) vfx.update(0.05);
    expect(vfx.activeCount).toBe(0);
    expect(vfx.object.geometry.instanceCount).toBe(0);
  });

  it('candy flies out from the burst point and falls', () => {
    const { vfx, posSize } = make();
    vfx.burstCorrect(0, 2, 0);
    vfx.update(0.1);
    // Slots 5 and up are candy: they left the burst point.
    let moved = 0;
    for (let i = 5; i < CORRECT_BURST_SPRITES; i++) {
      if (Math.hypot(posSize.getX(i), posSize.getZ(i)) > 0.05) moved += 1;
    }
    expect(moved).toBeGreaterThan(10);
    // It rises first, then gravity wins: the last height while it lives is below the highest one.
    let highest = posSize.getY(6);
    let last = highest;
    for (let i = 0; i < 17 && posSize.getW(6) > 0; i++) {
      vfx.update(0.05);
      if (posSize.getW(6) === 0) break;
      last = posSize.getY(6);
      highest = Math.max(highest, last);
    }
    expect(highest).toBeGreaterThan(2);
    expect(last).toBeLessThan(highest);
  });

  it('does not move on a simulation time of 0 (paused)', () => {
    const { vfx, posSize } = make();
    vfx.burstCorrect(0, 2, 0);
    vfx.update(0.1);
    const before = [posSize.getX(7), posSize.getY(7), posSize.getZ(7)];
    vfx.update(0);
    expect([posSize.getX(7), posSize.getY(7), posSize.getZ(7)]).toEqual(before);
    expect(vfx.activeCount).toBe(CORRECT_BURST_SPRITES);
  });

  it('never grows past the pool: new sprites take the oldest slots', () => {
    const { vfx } = make();
    for (let i = 0; i < 40; i++) vfx.burstCorrect(0, 1, 0);
    expect(vfx.activeCount).toBe(VFX_CAPACITY);
    expect(vfx.object.geometry.instanceCount).toBeLessThanOrEqual(VFX_CAPACITY);
    vfx.puffWrong(0, 1, 0);
    expect(vfx.activeCount).toBe(VFX_CAPACITY);
  });

  it('a wrong puff is smaller, and clear removes everything', () => {
    const { vfx } = make();
    vfx.puffWrong(0, 1, 0);
    expect(vfx.activeCount).toBe(WRONG_PUFF_SPRITES);
    expect(WRONG_PUFF_SPRITES).toBeLessThan(CORRECT_BURST_SPRITES);
    vfx.clear();
    expect(vfx.activeCount).toBe(0);
    expect(vfx.object.geometry.instanceCount).toBe(0);
  });

  it('a skeleton smoke puff takes its sprites and they all fade out', () => {
    const { vfx } = make();
    vfx.puffSmoke(1, 0.4, 2);
    expect(vfx.activeCount).toBe(SMOKE_PUFF_SPRITES);
    for (let i = 0; i < 20; i++) vfx.update(0.1);
    expect(vfx.activeCount).toBe(0);
  });
});
