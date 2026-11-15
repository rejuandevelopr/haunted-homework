import { describe, expect, it } from 'vitest';
import { Box3, Matrix4, Vector3 } from 'three';
import { buildColliders } from './colliders';
import { KIT_BOUNDS } from './kitBounds';
import { entryMatrix, parseLayout, type LayoutBounds, type PlacedEntry } from './layout';
import { LIGHT_ANCHORS, lightAnchors, pointLightPositions } from './SceneBuilder';
import { SIDEWALK_TOP, STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from './street.layout';
import {
  BRACKET,
  WALL_LANTERN,
  WALL_LANTERN_KIT,
  WALL_LANTERN_LIGHT,
  bracketWall,
  wallBrackets,
  wallLantern,
  wallLanternAt,
  wallLanternHook,
} from './wallLanterns';

const bounds: LayoutBounds = { min: [-20, -1, -20], max: [20, 20, 20] };
// A leaning door module on the right side of a street, outer face toward -X (the street center).
const door = parseLayout([{ kit: 'wall_timber_door', pos: [6, 0, 0], rotY: Math.PI, rotZ: -0.08, scale: 3 }], bounds)[0]!;

/** Model x (wall module, scale 1) of a world point: 0.5 is the street face. */
function modelX(wall: PlacedEntry, point: Vector3): number {
  return point.clone().applyMatrix4(new Matrix4().copy(entryMatrix(wall)).invert()).x;
}

/** The 8 corners of a unit box placed by `matrix`. */
function corners(matrix: Matrix4): Vector3[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5).applyMatrix4(matrix));
}

describe('wallLanterns', () => {
  it('hangs a plumb lantern out from the leaning wall, its ring at arm height', () => {
    const lantern = wallLantern(door, 0.33);
    expect(lantern.kit).toBe(WALL_LANTERN_KIT);
    expect(lantern.rotZ).toBe(0);
    const hook = wallLanternHook(lantern);
    expect(hook.y).toBeCloseTo(WALL_LANTERN.armY);
    // The face at that height leans in by armY * tan(lean): reach is measured from there.
    const faceX = 4.5 - WALL_LANTERN.armY * Math.tan(0.08);
    expect(hook.x).toBeCloseTo(faceX - WALL_LANTERN.reach, 2);
    expect(hook.z).toBeCloseTo(-0.33 * 3, 5);
  });

  it('finds the wall a lantern hangs from, and none for a lantern in the open', () => {
    const lantern = wallLantern(door, -0.3);
    const found = bracketWall(lantern, [door, lantern]);
    expect(found?.wall).toBe(door);
    expect(found!.along).toBeCloseTo(-0.3, 3);
    expect(bracketWall({ ...lantern, pos: [0, 2, 0] }, [door])).toBeNull();
  });

  it('builds a plate flat on the wall face, a level arm, a brace and a knob', () => {
    const lantern = wallLantern(door, 0.33);
    const parts = wallBrackets([door, lantern]);
    expect(parts.map((p) => p.kind)).toEqual(['plate', 'arm', 'brace', 'knob']);
    const plate = parts[0]!.matrix;
    // Back face corners lie on the street face, top and bottom (it tilts with the lean).
    for (const corner of corners(plate)) {
      const x = modelX(door, corner);
      expect(x).toBeGreaterThan(0.5 - 1e-4);
      expect(x).toBeLessThan(0.5 + BRACKET.plate.depth / 3 + 1e-4);
    }
    const arm = parts[1]!.matrix;
    expect(new Vector3(1, 0, 0).transformDirection(arm).y).toBeCloseTo(0, 6);
    // The arm runs from the plate to past the ring.
    const tip = new Vector3(0.5, 0, 0).applyMatrix4(arm);
    expect(tip.distanceTo(wallLanternHook(lantern))).toBeCloseTo(BRACKET.arm.tip, 3);
    // Every part stands in front of the wall, none inside it.
    for (const { matrix } of parts) for (const corner of corners(matrix)) expect(modelX(door, corner)).toBeGreaterThan(0.5 - 1e-4);
  });

  it('puts the point light out from the flame, away from the wall and a little lower', () => {
    const lantern = wallLantern(door, 0);
    const [flame] = lightAnchors([lantern]);
    const [light] = pointLightPositions([lantern]);
    expect(flame!.y - lantern.pos[1]).toBeCloseTo(LIGHT_ANCHORS.lantern_bracket![1] * lantern.scale);
    // Toward -X: the street center for a right side wall.
    expect(light!.x).toBeCloseTo(flame!.x - WALL_LANTERN_LIGHT.out);
    expect(light!.y).toBeCloseTo(flame!.y - WALL_LANTERN_LIGHT.down);
    expect(light!.z).toBeCloseTo(flame!.z);
  });

  it('throws when no street wall stands at the spot', () => {
    expect(() => wallLanternAt([door], -1, 0)).toThrow(/No ground floor street wall/);
    expect(() => wallLanternAt([door], 1, 5)).toThrow(/No ground floor street wall/);
  });

  describe('in the street layout', () => {
    const entries = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
    const lanterns = entries.filter((e) => e.kit === WALL_LANTERN_KIT);

    it('mounts every bracket on a door module, clear of the doorway and the corner posts', () => {
      expect(lanterns.length).toBeGreaterThan(0);
      for (const lantern of lanterns) {
        const { wall, along } = bracketWall(lantern, entries)!;
        expect(wall.kit).toBe('wall_timber_door');
        const half = BRACKET.plate.width / 2 / wall.scale;
        // Doorway: model z ±0.2 (facadeDetails.ts DOORWAY). Corner posts from ±0.45.
        expect(Math.abs(along) - half).toBeGreaterThan(0.2);
        expect(Math.abs(along) + half).toBeLessThan(0.45);
      }
    });

    it('keeps lantern and bracket under the jutting upper story and over head height', () => {
      const parts = wallBrackets(entries);
      for (const { matrix } of parts) for (const corner of corners(matrix)) expect(corner.y).toBeLessThan(2.98);
      for (const lantern of lanterns) {
        const { min, max } = KIT_BOUNDS[lantern.kit];
        const box = new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(entryMatrix(lantern));
        expect(box.max.y).toBeLessThan(2.98);
        // The player's capsule on the sidewalk is 1.7 m tall.
        expect(box.min.y).toBeGreaterThan(SIDEWALK_TOP + 1.7);
        // The lantern clears its wall by more than 0.3 m.
        const { wall } = bracketWall(lantern, entries)!;
        for (let i = 0; i < 8; i += 1) {
          const corner = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
          expect((modelX(wall, corner) - 0.5) * wall.scale).toBeGreaterThan(0.3);
        }
      }
    });

    it('lets the player walk under the lanterns along the sidewalk', () => {
      const { bvh } = buildColliders(lanterns);
      // No lantern collider box reaches down into the capsule's height on the sidewalk.
      const box = new Box3();
      bvh.geometry.computeBoundingBox();
      box.copy(bvh.geometry.boundingBox!);
      expect(box.min.y).toBeGreaterThan(SIDEWALK_TOP + 1.7);
    });
  });
});
