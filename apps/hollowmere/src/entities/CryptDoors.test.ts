import { Box3, Group, type Mesh, type MeshBasicMaterial, type PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { CRYPT_DOORS, CRYPT_STATIONS } from '../level/crypt.layout';
import { buildDoorSlab, type BuiltDoor, type DoorId } from '../level/doorSlabs';
import { ALTAR_GLOW, CRYPT_OPENINGS, CryptDoors, DOOR_OPEN_SECONDS, createSoftGlowMaterial } from './CryptDoors';

function make() {
  const doors: Partial<Record<DoorId, BuiltDoor>> = {};
  for (const placement of CRYPT_DOORS) doors[placement.id] = buildDoorSlab(placement);
  const parent = new Group();
  const [ax, , az] = CRYPT_STATIONS.numericAltar.anchor;
  const crypt = new CryptDoors(doors, CRYPT_DOORS, { x: ax, z: az }, parent);
  return { crypt, doors, parent };
}

describe('CryptDoors', () => {
  it('has the order door, the match door, the altar and the exit, all closed at first', () => {
    const { crypt, doors, parent } = make();
    expect([...crypt.ids].sort()).toEqual([...CRYPT_OPENINGS].sort());
    for (const id of CRYPT_OPENINGS) {
      expect(crypt.isOpen(id)).toBe(false);
      expect(crypt.progressOf(id)).toBe(0);
    }
    expect(doors.orderDoor!.slab.position.y).toBe(0);
    // Every glow starts hidden: one per door in its root, one for the altar in the parent.
    for (const door of Object.values(doors)) expect(door!.root.children.some((c) => c.name === 'crypt-opening-glow' && c.visible)).toBe(false);
    expect(parent.children).toHaveLength(1);
    expect(parent.children[0]!.visible).toBe(false);
  });

  it('lights the altar with a soft transparent glow, opaque in the middle and clear at the rim', () => {
    const { parent } = make();
    const material = (parent.children[0] as Mesh<PlaneGeometry, MeshBasicMaterial>).material;
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    const soft = createSoftGlowMaterial();
    const image = soft.map!.image as { data: Uint8Array; width: number };
    const data = image.data;
    const size = image.width;
    const alphaAt = (x: number, y: number) => data[(y * size + x) * 4 + 3]!;
    expect(alphaAt(size / 2, size / 2)).toBeGreaterThan(180);
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(size - 1, size / 2)).toBeLessThan(10);
  });

  it('fills a doorway with an opaque glow, so the ink outline sees the plate and not the wall behind it', () => {
    const { doors } = make();
    const plate = doors.exit!.root.children.find((c) => c.name === 'crypt-opening-glow') as Mesh<PlaneGeometry, MeshBasicMaterial>;
    expect(plate.material.transparent).toBe(false);
    expect(plate.material.depthWrite).toBe(true);
    const data = (createSoftGlowMaterial('doorway').map!.image as { data: Uint8Array }).data;
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255);
  });

  it('sinks a door slab below the floor over DOOR_OPEN_SECONDS and shows the glow behind it', () => {
    const { crypt, doors } = make();
    crypt.open('orderDoor');
    expect(crypt.isOpen('orderDoor')).toBe(true);
    crypt.update(DOOR_OPEN_SECONDS / 2);
    expect(crypt.progressOf('orderDoor')).toBeCloseTo(0.5, 6);
    const half = doors.orderDoor!.slab.position.y;
    expect(half).toBeLessThan(0);
    crypt.update(DOOR_OPEN_SECONDS);
    expect(crypt.progressOf('orderDoor')).toBe(1);
    const top = new Box3().setFromObject(doors.orderDoor!.slab).max.y;
    expect(top).toBeLessThanOrEqual(0);
    expect(doors.orderDoor!.slab.position.y).toBeLessThan(half);
    const glow = doors.orderDoor!.root.children.find((c) => c.name === 'crypt-opening-glow')!;
    expect(glow.visible).toBe(true);
    // The other doors did not move.
    expect(doors.matchDoor!.slab.position.y).toBe(0);
    expect(crypt.progressOf('exit')).toBe(0);
  });

  it('lights the altar glow without moving a slab, behind the keypad', () => {
    const { crypt, parent } = make();
    crypt.open('numericAltar');
    crypt.update(0.1);
    const glow = parent.children[0]!;
    expect(glow.visible).toBe(true);
    expect(glow.position.y).toBe(ALTAR_GLOW.y);
    // Behind the keypad anchor (the wall is at lower z), never in front of it.
    expect(glow.position.z).toBeLessThan(CRYPT_STATIONS.numericAltar.anchor[2]);
  });

  it('keeps an open door open when opened again, ignores a step of 0 and a negative step, and closeAll shuts all at once', () => {
    const { crypt, doors } = make();
    crypt.open('exit');
    crypt.update(0);
    crypt.update(-1);
    expect(crypt.progressOf('exit')).toBe(0);
    crypt.update(10);
    crypt.open('exit');
    crypt.update(10);
    expect(crypt.progressOf('exit')).toBe(1);
    crypt.open('matchDoor');
    crypt.update(0.2);
    crypt.closeAll();
    for (const id of CRYPT_OPENINGS) {
      expect(crypt.isOpen(id)).toBe(false);
      expect(crypt.progressOf(id)).toBe(0);
    }
    expect(doors.exit!.slab.position.y).toBe(0);
    expect(doors.exit!.root.children.some((c) => c.name === 'crypt-opening-glow' && c.visible)).toBe(false);
  });

  it('skips a placement without a door and a Crypt without an altar', () => {
    const doors: Partial<Record<DoorId, BuiltDoor>> = { exit: buildDoorSlab(CRYPT_DOORS[2]!) };
    const parent = new Group();
    const crypt = new CryptDoors(doors, CRYPT_DOORS, null, parent);
    expect(crypt.ids).toEqual(['exit']);
    expect(parent.children).toHaveLength(0);
    crypt.open('orderDoor');
    expect(crypt.isOpen('orderDoor')).toBe(false);
    expect(crypt.progressOf('orderDoor')).toBe(0);
  });
});
