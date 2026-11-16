import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetLoader, type ModelLoader } from '../core/AssetLoader';
import { isToonMaterial } from '../render/toonMaterials';
import { KIT_BOUNDS } from './kitBounds';
import type { KitKey } from './kitRegistry';
import { entryMatrix, parseLayout, type LayoutBounds } from './layout';
import { streetStones } from './cobbles';
import {
  CANDLE_LIGHT_LIFT,
  CANDLE_WICKS,
  FLAME_BOUNDS,
  KIT_CANDLE_FLAME,
  LIGHT_ANCHORS,
  buildCandles,
  buildLevel,
  buildStreetStones,
  kitCandleFlames,
  layoutBounds,
  lightAnchors,
  pointLightPositions,
} from './SceneBuilder';
import { STREET_COBBLES, STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from './street.layout';
import { windowCandles } from './windows';

const bounds: LayoutBounds = { min: [-20, -1, -20], max: [20, 20, 20] };

/** Every fake model has two meshes; the second is offset, like a door in a wall piece. */
function fakeLoader(): ModelLoader {
  return {
    loadAsync() {
      const scene = new Group();
      scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: 0x4a5a6e })));
      const child = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: 0xf28c28 }));
      child.position.set(0.5, 0, 0);
      scene.add(child);
      return Promise.resolve({ scene } as unknown as GLTF);
    },
  };
}

const layout = parseLayout(
  [
    { kit: 'pumpkin', pos: [1, 0, 2], rotY: 0.5 },
    { kit: 'pumpkin', pos: [-3, 0, 4], rotY: 0, scale: 0.5 },
    { kit: 'wall_wood', pos: [6, 0, 0], rotY: Math.PI, rotZ: -0.05, scale: 3 },
    { kit: 'pumpkin', pos: [0, 0, -5], rotY: 1 },
    { kit: 'lamp_post', pos: [3, 0, 0], rotY: -Math.PI / 2 },
    { kit: 'cobble_road', pos: [0, 0, 0], rotY: 0, scale: 3 },
  ],
  bounds,
);

describe('buildLevel', () => {
  it('makes one instanced mesh per kit mesh, with one instance per entry', async () => {
    const level = await buildLevel(layout, new AssetLoader({ loader: fakeLoader(), baseUrl: '/' }));
    const meshes = level.root.children as InstancedMesh[];
    // 4 kits x 2 meshes, however many pumpkins there are.
    expect(meshes).toHaveLength(8);
    expect(level.meshCount).toBe(8);
    const pumpkins = meshes.filter((m) => m.name.startsWith('pumpkin:'));
    expect(pumpkins).toHaveLength(2);
    for (const mesh of pumpkins) expect(mesh.count).toBe(3);
    for (const mesh of meshes) {
      expect(mesh).toBeInstanceOf(InstancedMesh);
      expect(isToonMaterial(mesh.material as MeshStandardMaterial)).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
      expect(mesh.castShadow).toBe(!mesh.name.startsWith('cobble_road:'));
    }
  });

  it('places each instance at its entry transform times the mesh offset inside the model', async () => {
    const level = await buildLevel(layout, new AssetLoader({ loader: fakeLoader(), baseUrl: '/' }));
    const [, offsetMesh] = (level.root.children as InstancedMesh[]).filter((m) => m.name.startsWith('pumpkin:'));
    const pumpkinEntries = layout.filter((e) => e.kit === 'pumpkin');
    const actual = new Matrix4();
    pumpkinEntries.forEach((entry, i) => {
      offsetMesh!.getMatrixAt(i, actual);
      const expected = entryMatrix(entry).multiply(new Matrix4().makeTranslation(0.5, 0, 0));
      expect(actual.elements.map((v) => +v.toFixed(6))).toEqual(expected.elements.map((v) => +v.toFixed(6)));
    });
  });

  it('adds the cobbled road as instanced stones with ground toon materials, a few draw calls in all', async () => {
    const level = await buildLevel(layout, new AssetLoader({ loader: fakeLoader(), baseUrl: '/' }), { cobbles: STREET_COBBLES });
    expect(level.meshCount).toBe(8 + 3);
    const stones = buildStreetStones(STREET_COBBLES);
    expect(stones.map((m) => m.name)).toEqual(['street:cobble', 'street:curb', 'street:gap-floor']);
    const all = streetStones(STREET_COBBLES);
    expect(stones[0]!.count).toBe(all.filter((s) => s.kind === 'cobble').length);
    expect(stones[1]!.count).toBe(all.filter((s) => s.kind === 'curb').length);
    for (const mesh of stones) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        expect(isToonMaterial(material)).toBe(true);
        expect(material.defines?.['HLK_LIGHT_POOLS']).toBe('');
      }
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(true);
    }
    // One material per face group: stone-blue tops, mist rims, dark sides.
    expect((stones[0]!.material as MeshStandardMaterial[]).map((m) => m.name)).toEqual([
      'toon:stone-blue:pools',
      'toon:mist:pools',
      'toon:night-navy:pools',
    ]);
  });

  it('reports light anchors for light kits and bounds around every entry', async () => {
    const level = await buildLevel(layout, new AssetLoader({ loader: fakeLoader(), baseUrl: '/' }));
    expect(level.lightAnchors).toHaveLength(1);
    const [x, y, z] = LIGHT_ANCHORS.lamp_post!;
    const expected = new Vector3(x, y, z).applyMatrix4(entryMatrix(layout[4]!));
    expect(level.lightAnchors[0]!.distanceTo(expected)).toBeLessThan(1e-6);
    // The arm reaches toward -X from the post at x = 3.
    expect(level.lightAnchors[0]!.x).toBeLessThan(3);
    expect(level.bounds.equals(layoutBounds(layout))).toBe(true);
    // Pumpkin and lamp pivots sit inside their models (a wall's pivot is its cell center, outside the panel).
    for (const entry of layout.filter((e) => e.kit !== 'wall_wood')) {
      expect(level.bounds.containsPoint(new Vector3(...entry.pos))).toBe(true);
    }
  });
});

describe('light anchors and flames', () => {
  const lightKits = Object.keys(LIGHT_ANCHORS) as KitKey[];

  it('puts every light anchor in the middle of its flame, inside the lantern glass', () => {
    for (const kit of lightKits) {
      const anchor = LIGHT_ANCHORS[kit]!;
      const flame = FLAME_BOUNDS[kit];
      expect(flame, kit).toBeDefined();
      for (let a = 0; a < 3; a += 1) {
        expect(anchor[a], `${kit} axis ${a}`).toBeGreaterThanOrEqual(flame!.min[a]!);
        expect(anchor[a], `${kit} axis ${a}`).toBeLessThanOrEqual(flame!.max[a]!);
      }
      // The middle half of the flame's height: never up at the lantern's roof.
      const quarter = (flame!.max[1] - flame!.min[1]) / 4;
      expect(anchor[1], kit).toBeGreaterThanOrEqual(flame!.min[1] + quarter);
      expect(anchor[1], kit).toBeLessThanOrEqual(flame!.max[1] - quarter);
      // Lantern glass lies inside the lantern model, under its roof (candle flames rise over the wax).
      if (!CANDLE_WICKS[kit]) {
        const model = KIT_BOUNDS[kit];
        for (let a = 0; a < 3; a += 1) {
          expect(flame!.min[a], `${kit} axis ${a}`).toBeGreaterThanOrEqual(model.min[a]!);
          expect(flame!.max[a], `${kit} axis ${a}`).toBeLessThan(model.max[a]!);
        }
      }
    }
  });

  it('lights every street lantern and candle from inside its flame bounds', () => {
    const entries = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS).filter((e) => LIGHT_ANCHORS[e.kit]);
    expect(entries.map((e) => e.kit)).toContain('candle_cluster');
    const anchors = lightAnchors(entries);
    const local = new Vector3();
    entries.forEach((entry, i) => {
      local.copy(anchors[i]!).applyMatrix4(entryMatrix(entry).invert());
      const { min, max } = FLAME_BOUNDS[entry.kit]!;
      for (let a = 0; a < 3; a += 1) {
        expect(local.getComponent(a)).toBeGreaterThanOrEqual(min[a]! - 1e-6);
        expect(local.getComponent(a)).toBeLessThanOrEqual(max[a]! + 1e-6);
      }
    });
  });

  it('puts a flame on every wick of a candle kit, upright, inside its flame bounds', () => {
    const wicks = CANDLE_WICKS.candle_cluster!;
    fc.assert(
      fc.property(
        fc.tuple(fc.double({ min: -10, max: 10, noNaN: true }), fc.double({ min: 0, max: 2, noNaN: true }), fc.double({ min: -10, max: 10, noNaN: true })),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: 0.3, max: 2, noNaN: true }),
        (pos, rotY, scale) => {
          const [entry] = parseLayout([{ kit: 'candle_cluster', pos, rotY, scale }], bounds);
          const flames = kitCandleFlames([entry!]);
          expect(flames).toHaveLength(wicks.length);
          const toModel = entryMatrix(entry!).invert();
          const { min, max } = FLAME_BOUNDS.candle_cluster!;
          flames.forEach((flame, i) => {
            const center = new Vector3().setFromMatrixPosition(flame).applyMatrix4(toModel);
            const wick = wicks[i]!;
            expect(center.x).toBeCloseTo(wick[0], 6);
            expect(center.z).toBeCloseTo(wick[2], 6);
            // Its bottom sits just over the wick tip.
            expect(center.y - KIT_CANDLE_FLAME.height / 2).toBeCloseTo(wick[1] + KIT_CANDLE_FLAME.gap, 6);
            for (let a = 0; a < 3; a += 1) {
              expect(center.getComponent(a)).toBeGreaterThanOrEqual(min[a]! - 1e-6);
              expect(center.getComponent(a)).toBeLessThanOrEqual(max[a]! + 1e-6);
            }
            // Upright: its up axis is world up, flame height times the entry scale.
            const up = new Vector3().setFromMatrixColumn(flame, 1);
            expect(up.x).toBeCloseTo(0, 6);
            expect(up.z).toBeCloseTo(0, 6);
            expect(up.y).toBeCloseTo(KIT_CANDLE_FLAME.height * scale, 6);
          });
        },
      ),
      { numRuns: 100 },
    );
  });

  it('adds the kit candle flames to the one candle flame mesh and lifts the candle light over them', () => {
    const entries = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
    const clusters = entries.filter((e) => e.kit === 'candle_cluster');
    const meshes = buildCandles(entries);
    expect(meshes.map((m) => m.name)).toEqual(['window-candle:wax', 'candle-flame']);
    expect(meshes[1]!.count).toBe(windowCandles(entries).length + clusters.length * CANDLE_WICKS.candle_cluster!.length);
    for (const mesh of meshes) expect(isToonMaterial(mesh.material as MeshStandardMaterial)).toBe(true);

    const [flame] = lightAnchors(clusters);
    const [light] = pointLightPositions(clusters);
    expect(light!.x).toBeCloseTo(flame!.x, 6);
    expect(light!.z).toBeCloseTo(flame!.z, 6);
    expect(light!.y - flame!.y).toBeCloseTo(CANDLE_LIGHT_LIFT, 6);
  });

  it('builds only the flames when there are candle kits but no lit windows', () => {
    const entries = parseLayout([{ kit: 'candle_cluster', pos: [0, 0, 0], rotY: 0 }], bounds);
    const meshes = buildCandles(entries);
    expect(meshes.map((m) => m.name)).toEqual(['candle-flame']);
    expect(meshes[0]!.count).toBe(CANDLE_WICKS.candle_cluster!.length);
    expect(buildCandles([])).toEqual([]);
  });
});
