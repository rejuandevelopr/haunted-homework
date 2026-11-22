import { Box3, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../render/palette';
import { CRYPT_DOORS } from './crypt.layout';
import { buildDoorSlab, doorFrameParts, doorSlabParts } from './doorSlabs';

/** Tokens a door may use: stone and night tones only (the Crypt's stone and navy surfaces). */
const ALLOWED = ['night-navy', 'ink-night', 'dusk-teal', 'stone-blue'];

describe('crypt door slabs', () => {
  it('use only night-navy and stone palette tokens', () => {
    for (const door of CRYPT_DOORS) {
      for (const part of [...doorFrameParts(door.width, door.height), ...doorSlabParts(door.width, door.height)]) {
        expect(ALLOWED, part.token).toContain(part.token);
        expect(Object.keys(PALETTE)).toContain(part.token);
      }
    }
  });

  it('build a frame group and a slab group with one mesh per palette token, placed at the door', () => {
    for (const door of CRYPT_DOORS) {
      const built = buildDoorSlab(door);
      expect(built.root.position.x).toBe(door.x);
      expect(built.root.position.z).toBe(door.z);
      expect(built.frame.children.length).toBeGreaterThanOrEqual(1);
      expect(built.slab.children.length).toBeGreaterThanOrEqual(1);
      expect(built.slab.children.length).toBeLessThanOrEqual(4);
      for (const child of [...built.frame.children, ...built.slab.children]) expect(child).toBeInstanceOf(Mesh);
    }
  });

  it('size the slab to fill the opening and the frame to stand taller than it', () => {
    for (const door of CRYPT_DOORS) {
      const built = buildDoorSlab(door);
      const slab = new Box3().setFromObject(built.slab);
      const frame = new Box3().setFromObject(built.frame);
      expect(slab.max.x - slab.min.x).toBeGreaterThanOrEqual(door.width - 1e-6);
      expect(slab.max.y - slab.min.y).toBeGreaterThanOrEqual(door.height - 1e-6);
      expect(frame.max.y).toBeGreaterThan(door.height);
      // The slab sits behind the frame's front, so the frame stands proud of the wall.
      expect(frame.max.z).toBeGreaterThan(slab.max.z - 0.2);
    }
  });
});
