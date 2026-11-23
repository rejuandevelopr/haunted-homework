import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BoxGeometry, PerspectiveCamera, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { SEED_CAPACITY, SEED_COUNT, SEED_LIFETIME_SECONDS, SEED_SPEED, SEED_SPREAD } from '../rules/boss';
import { SEED_WAX } from '../rules/candle';
import { SEED_AIM_BELOW_EYE, Seeds } from './Seeds';

/** The player at (0, 1.6, 10), looking down the hall toward the warden at the far end. */
function make(): { seeds: Seeds; camera: PerspectiveCamera } {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1.6, 10);
  return { seeds: new Seeds(camera), camera };
}

const ORIGIN = [0, 2.5, -4] as const;

function velocityOf(seeds: Seeds, slot: number): Vector3 {
  const before = seeds.positionOf(slot, new Vector3());
  seeds.update(0.1);
  return seeds.positionOf(slot, new Vector3()).sub(before).multiplyScalar(10);
}

describe('Seeds', () => {
  it('is one instanced mesh of 12 that draws nothing while no seed flies', () => {
    const { seeds } = make();
    expect(seeds.mesh.count).toBe(SEED_CAPACITY);
    expect(SEED_CAPACITY).toBe(12);
    expect(seeds.mesh.visible).toBe(false);
    seeds.release(...ORIGIN);
    expect(seeds.mesh.visible).toBe(true);
    seeds.clear();
    expect(seeds.mesh.visible).toBe(false);
  });

  it('throws a volley of 3 seeds, at most 3 m/s, fanned 0.35 rad apart in the heading', () => {
    const { seeds } = make();
    expect(seeds.release(...ORIGIN)).toBe(SEED_COUNT);
    expect(seeds.activeCount).toBe(3);
    const headings: number[] = [];
    for (let slot = 0; slot < SEED_COUNT; slot++) {
      const v = velocityOf(seeds, slot);
      expect(v.length()).toBeLessThanOrEqual(SEED_SPEED + 1e-3);
      expect(v.length()).toBeCloseTo(SEED_SPEED, 2);
      headings.push(Math.atan2(v.x, v.z));
    }
    expect(headings[1]! - headings[0]!).toBeCloseTo(SEED_SPREAD, 3);
    expect(headings[2]! - headings[1]!).toBeCloseTo(SEED_SPREAD, 3);
    // The middle seed flies straight at the player's chest (no homing: the aim is fixed at the throw).
    const middle = new Vector3(0, 1.6 - SEED_AIM_BELOW_EYE - ORIGIN[1], 10 - ORIGIN[2]).normalize();
    expect(velocityOf(seeds, 1).normalize().distanceTo(middle)).toBeLessThan(1e-3);
  });

  it('does not steer after the throw: the seeds fly on when the player steps aside', () => {
    const { seeds, camera } = make();
    seeds.release(...ORIGIN);
    const first = velocityOf(seeds, 1);
    camera.position.x = 3;
    const second = velocityOf(seeds, 1);
    expect(second.distanceTo(first)).toBeLessThan(1e-4);
  });

  it('expires every seed after 6 seconds', () => {
    const { seeds } = make();
    // Aimed away from the player: from the player's own end of the hall, down the hall.
    seeds.release(0, 1.2, 12);
    seeds.update(SEED_LIFETIME_SECONDS - 0.5);
    expect(seeds.activeCount).toBe(3);
    seeds.update(0.6);
    expect(seeds.activeCount).toBe(0);
    expect(seeds.mesh.visible).toBe(false);
  });

  it('holds at most 12 seeds', () => {
    const { seeds } = make();
    for (let i = 0; i < 4; i++) expect(seeds.release(...ORIGIN)).toBe(3);
    expect(seeds.release(...ORIGIN)).toBe(0);
    expect(seeds.activeCount).toBe(12);
  });

  it('a seed that touches the player is used up, and takes 5 wax per hit', () => {
    const { seeds } = make();
    expect(SEED_WAX).toBe(5);
    // 3 m in front of the player, flying at them: it arrives in about a second.
    seeds.release(0, 1.2, 7);
    expect(seeds.contact()).toBe(0);
    let hits = 0;
    for (let i = 0; i < 40; i++) {
      seeds.update(1 / 20);
      hits += seeds.contact();
    }
    // Only the middle seed of the fan is aimed at the player.
    expect(hits).toBe(1);
    expect(seeds.activeCount).toBeLessThan(3);
  });

  it('can be dodged by stepping sideways before it arrives', () => {
    const { seeds, camera } = make();
    seeds.release(ORIGIN[0], 1.2, ORIGIN[2] + 8);
    camera.position.x = 3;
    let hits = 0;
    for (let i = 0; i < 80; i++) {
      seeds.update(1 / 20);
      hits += seeds.contact();
    }
    expect(hits).toBe(0);
  });

  it('a seed that touches a collider is gone', () => {
    const { seeds } = make();
    // A wall across the hall at z = 0, behind the player: the seeds fly past the player toward it.
    const wall = new BoxGeometry(20, 6, 0.4);
    wall.translate(0, 3, 0);
    seeds.setColliders(new MeshBVH(wall));
    seeds.release(0, 1.5, 14);
    let steps = 0;
    while (seeds.activeCount > 0 && steps < 400) {
      seeds.update(1 / 60);
      steps += 1;
    }
    expect(seeds.activeCount).toBe(0);
    // The seeds were gone long before the 6 s lifetime ran out.
    expect(steps / 60).toBeLessThan(SEED_LIFETIME_SECONDS);
  });

  it('ignores zero and negative time', () => {
    const { seeds } = make();
    seeds.release(...ORIGIN);
    const before = seeds.positionOf(0, new Vector3());
    seeds.update(0);
    seeds.update(-1);
    expect(seeds.positionOf(0, new Vector3()).equals(before)).toBe(true);
  });

  it('never has more seeds than slots, whatever is released and cleared', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('release', 'update', 'clear'), { maxLength: 40 }), (ops) => {
        const { seeds } = make();
        for (const op of ops) {
          if (op === 'release') seeds.release(...ORIGIN);
          else if (op === 'update') seeds.update(0.5);
          else seeds.clear();
          expect(seeds.activeCount).toBeGreaterThanOrEqual(0);
          expect(seeds.activeCount).toBeLessThanOrEqual(SEED_CAPACITY);
          expect(seeds.mesh.visible).toBe(seeds.activeCount > 0);
        }
      }),
      { numRuns: 100 },
    );
  });
});
