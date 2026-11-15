import { describe, expect, it } from 'vitest';
import { Box3, DoubleSide, Raycaster, Vector3 } from 'three';
import { COLLIDER_BOUNDS, MAX_COLLIDER_BOTTOM, buildColliderGeometry, buildColliders, isSolidKit } from './colliders';
import { parseLayout, type LayoutBounds, type PlacedEntry } from './layout';
import { STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from './street.layout';

const bounds: LayoutBounds = { min: [-50, -5, -50], max: [50, 50, 50] };

/** World box around every collider of a layout. */
function boxOf(layout: PlacedEntry[]): Box3 {
  const geometry = buildColliderGeometry(layout);
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

describe('colliders', () => {
  it('makes one box (12 triangles) per solid entry and skips ground tiles', () => {
    const layout = parseLayout(
      [
        { kit: 'pumpkin', pos: [1, 0, 2], rotY: 0.5 },
        { kit: 'wall_wood', pos: [4, 0, 0], rotY: Math.PI, scale: 3 },
        { kit: 'cobble_road', pos: [0, 0, 0], rotY: 0, scale: 3 },
      ],
      bounds,
    );
    const geometry = buildColliderGeometry(layout);
    expect(geometry.index!.count / 36).toBe(2);
    expect(geometry.getAttribute('position').count).toBe(16);
    expect(isSolidKit('cobble_road')).toBe(false);
    expect(isSolidKit('pumpkin')).toBe(true);
  });

  it('skips entries that start above head height, such as roofs', () => {
    const layout = parseLayout(
      [
        { kit: 'roof_gable', pos: [0, 3, 0], rotY: 0, scale: 3 },
        { kit: 'wall_wood', pos: [0, 3, 0], rotY: 0, scale: 3 },
        { kit: 'wall_wood', pos: [0, 0, 0], rotY: 0, scale: 3 },
      ],
      bounds,
    );
    expect(layout[0]!.pos[1]).toBeGreaterThan(MAX_COLLIDER_BOTTOM);
    expect(buildColliders(layout).boxCount).toBe(1);
  });

  it('puts a box where the model stands, turned and scaled like the entry', () => {
    // Wall at x = 4 turned to face -X: its 0.3 m thick box covers x 2.5..2.8, 3 m wide and 3 m high.
    const layout = parseLayout([{ kit: 'wall_wood', pos: [4, 0, 0], rotY: Math.PI, scale: 3 }], bounds);
    const box = boxOf(layout);
    expect(box.min.x).toBeCloseTo(4 - 1.5);
    expect(box.max.x).toBeCloseTo(4 - 1.2);
    expect(box.min.z).toBeCloseTo(-1.5);
    expect(box.max.z).toBeCloseTo(1.5);
    expect(box.max.y).toBeCloseTo(3);
  });

  it('keeps only the pole of a lamp post solid, so its arm does not block the street', () => {
    const layout = parseLayout([{ kit: 'lamp_post', pos: [0, 0, 0], rotY: 0 }], bounds);
    const box = boxOf(layout);
    expect(box.max.z).toBeCloseTo(COLLIDER_BOUNDS.lamp_post!.max[2]);
  });

  it('builds a BVH for the whole street that a ray can hit', () => {
    const { bvh, boxCount } = buildColliders(parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS));
    expect(boxCount).toBeGreaterThan(50);
    // From the middle of the street, straight to the right: the ground floor facade at x = 4.5.
    const hit = bvh.raycastFirst(new Raycaster(new Vector3(0, 1, 0), new Vector3(1, 0, 0)).ray, DoubleSide);
    expect(hit).not.toBeNull();
    expect(hit!.point.x).toBeGreaterThan(1.5);
    expect(hit!.point.x).toBeLessThan(5);
  });
});
