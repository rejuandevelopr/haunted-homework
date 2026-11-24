import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetLoader, type ModelLoader } from '../core/AssetLoader';
import type { PlayerOptions } from '../entities/PlayerController';
import { LayoutError } from '../level/layout';
import type { ZoneWorldDef } from '../level/zoneWorlds';
import { ZoneWorlds, type ZoneStage } from './ZoneWorlds';

function fakeLoader(): ModelLoader & { calls: number } {
  const loader = {
    calls: 0,
    loadAsync() {
      loader.calls += 1;
      const scene = new Group();
      scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: 0x4a5a6e })));
      return Promise.resolve({ scene } as unknown as GLTF);
    },
  };
  return loader;
}

function def(zone: ZoneWorldDef['zone'], overrides: Partial<ZoneWorldDef> = {}): ZoneWorldDef {
  return {
    zone,
    layout: [
      { kit: 'lamp_post', pos: [1, 0, 2], rotY: 0 },
      { kit: 'pumpkin', pos: [-2, 0, 4], rotY: 0.5 },
    ],
    layoutBounds: { min: [-10, -1, -10], max: [10, 10, 10] },
    walkBounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 },
    groundHeight: () => 0,
    spawn: { x: 1, z: 3, yaw: 0.5 },
    wispArea: { x: 0, z: 0, halfWidth: 2, halfDepth: 0.5, y: 1.6 },
    stationAnchors: { runeAltar: [0, 0, 0], candleRow: [1, 0, 0], spiritChains: [2, 0, 0] },
    scrollAnchor: [0, 5, 0],
    skeletonSpawns: [],
    streetLamps: [],
    ...overrides,
  };
}

function setup(defs: Partial<Record<ZoneWorldDef['zone'], ZoneWorldDef>>) {
  const loader = fakeLoader();
  const worlds = new ZoneWorlds(new AssetLoader({ loader, baseUrl: '/' }), { defs });
  const scene = new Group();
  const overlay = new Group();
  const worldCalls: PlayerOptions[] = [];
  const teleports: number[][] = [];
  let refreshes = 0;
  const stage: ZoneStage = {
    scene,
    overlay,
    shadowArea: new Box3(),
    viewer: new Vector3(),
    player: {
      setWorld: (options) => worldCalls.push(options),
      teleport: (...args) => teleports.push(args.map((n) => n ?? Number.NaN)),
    },
    timeOfDay: { refresh: () => (refreshes += 1) },
  };
  return { loader, worlds, scene, overlay, stage, worldCalls, teleports, refreshes: () => refreshes };
}

describe('ZoneWorlds.build', () => {
  it('builds a zone once and returns the cached world', async () => {
    const { worlds, loader } = setup({ marketStreet: def('marketStreet') });
    const first = await worlds.build('marketStreet');
    const callsAfterFirst = loader.calls;
    const second = await worlds.build('marketStreet');
    expect(second).toBe(first);
    expect(loader.calls).toBe(callsAfterFirst);
    expect(worlds.isBuilt('marketStreet')).toBe(true);
    expect(worlds.get('marketStreet')).toBe(first);
  });

  it('shares one build between concurrent calls', async () => {
    const { worlds } = setup({ marketStreet: def('marketStreet') });
    const [a, b] = await Promise.all([worlds.build('marketStreet'), worlds.build('marketStreet')]);
    expect(a).toBe(b);
  });

  it('builds the level, colliders, lantern lights and embers from the layout', async () => {
    const { worlds } = setup({ marketStreet: def('marketStreet') });
    const world = await worlds.build('marketStreet');
    expect(world.level.meshCount).toBeGreaterThan(0);
    expect(world.colliders.boxCount).toBeGreaterThan(0);
    expect(world.lanternLights.lights.length).toBeGreaterThan(0);
    expect(world.embers.count).toBe(world.level.lightAnchors.length * 22);
  });

  it('rejects a zone without a definition', async () => {
    const { worlds } = setup({});
    expect(worlds.has('crypt')).toBe(false);
    await expect(worlds.build('crypt')).rejects.toThrow(/No zone world/);
  });

  it('rejects a layout that fails parseLayout and does not cache the failure', async () => {
    const bad = def('marketStreet', { layout: [{ kit: 'no_such_kit', pos: [0, 0, 0], rotY: 0 }] });
    const { worlds } = setup({ marketStreet: bad });
    await expect(worlds.build('marketStreet')).rejects.toBeInstanceOf(LayoutError);
    expect(worlds.isBuilt('marketStreet')).toBe(false);
    await expect(worlds.build('marketStreet')).rejects.toBeInstanceOf(LayoutError);
  });
});

describe('ZoneWorlds doors', () => {
  it('adds the door slabs of a definition to the level root and keeps them by id', async () => {
    const door = { id: 'orderDoor', x: 0, z: 4, rotY: 0, width: 2.4, height: 3.2 } as const;
    const { worlds } = setup({ crypt: def('crypt', { doors: [door] }), marketStreet: def('marketStreet') });
    const crypt = await worlds.build('crypt');
    expect(Object.keys(crypt.doors)).toEqual(['orderDoor']);
    expect(crypt.level.root.children).toContain(crypt.doors.orderDoor!.root);
    expect(crypt.doors.orderDoor!.root.position.z).toBe(4);
    // The openings that move the slabs come with the doors.
    expect(crypt.cryptDoors?.ids).toEqual(['orderDoor']);
    // A zone without doors has none.
    const market = await worlds.build('marketStreet');
    expect(market.doors).toEqual({});
    expect(market.cryptDoors).toBeNull();
  });
});

describe('ZoneWorlds bells', () => {
  it('adds the bells of a definition to the level root, beam and pivot each, and keeps them in order', async () => {
    const bells = [
      { id: 'left', x: -4, y: 3.5, z: 0, rotY: Math.PI / 2, scale: 0.85, beamLength: 3.4 },
      { id: 'far', x: 0, y: 4.4, z: -14, rotY: 0, scale: 0.6, beamLength: 3.2 },
    ] as const;
    const { worlds } = setup({ bellTower: def('bellTower', { bells }), marketStreet: def('marketStreet') });
    const tower = await worlds.build('bellTower');
    expect(tower.bells).toHaveLength(2);
    for (const [i, bell] of tower.bells.entries()) {
      expect(tower.level.root.children).toContain(bell.root);
      expect(bell.root.position.x).toBe(bells[i]!.x);
      expect(bell.root.children).toContain(bell.beam);
      expect(bell.root.children).toContain(bell.pivot);
    }
    // A zone without bells has none.
    expect((await worlds.build('marketStreet')).bells).toEqual([]);
  });
});

describe('ZoneWorlds.buildLater', () => {
  it('builds the later zones one at a time from the scheduler, and skips built zones and zones without a world', async () => {
    const { worlds } = setup({ marketStreet: def('marketStreet'), graveyardGate: def('graveyardGate'), crypt: def('crypt') });
    await worlds.build('marketStreet');
    const builtAtSchedule: boolean[][] = [];
    const schedule = (run: () => void): void => {
      builtAtSchedule.push([worlds.isBuilt('graveyardGate'), worlds.isBuilt('crypt')]);
      run();
    };
    await worlds.buildLater(['marketStreet', 'graveyardGate', 'crypt', 'bellTower'], schedule);
    // One schedule call per zone that needed a build, each started after the one before finished.
    expect(builtAtSchedule).toEqual([
      [false, false],
      [true, false],
    ]);
    expect(worlds.isBuilt('graveyardGate')).toBe(true);
    expect(worlds.isBuilt('crypt')).toBe(true);
    expect(worlds.isBuilt('bellTower')).toBe(false);
  });

  it('swallows a failed build, keeps going, and lets the build be retried later', async () => {
    const bad = def('graveyardGate', { layout: [{ kit: 'no_such_kit', pos: [0, 0, 0], rotY: 0 }] });
    const { worlds } = setup({ graveyardGate: bad, crypt: def('crypt') });
    await expect(worlds.buildLater(['graveyardGate', 'crypt'], (run) => run())).resolves.toBeUndefined();
    expect(worlds.isBuilt('graveyardGate')).toBe(false);
    expect(worlds.isBuilt('crypt')).toBe(true);
    await expect(worlds.build('graveyardGate')).rejects.toBeInstanceOf(LayoutError);
  });
});

describe('ZoneWorlds.activate', () => {
  it('throws when the zone is not built', () => {
    const { worlds, stage } = setup({ marketStreet: def('marketStreet') });
    expect(() => worlds.activate('marketStreet', stage)).toThrow(/not built/);
  });

  it('puts the world in the scene and points the player, shadows and time of day at it', async () => {
    const { worlds, stage, scene, overlay, worldCalls, teleports, refreshes } = setup({ marketStreet: def('marketStreet') });
    const built = await worlds.build('marketStreet');
    const active = worlds.activate('marketStreet', stage);
    expect(active).toBe(built);
    expect(worlds.active).toBe(built);
    expect(scene.children).toContain(built.level.root);
    expect(scene.children).toContain(built.lanternLights);
    expect(overlay.children).toContain(built.embers);
    expect(worldCalls).toHaveLength(1);
    expect(worldCalls[0]!.bvh).toBe(built.colliders.bvh);
    expect(worldCalls[0]!.bounds).toBe(built.def.walkBounds);
    expect(teleports).toEqual([[1, 3, 0.5, 0]]);
    expect(stage.shadowArea.equals(built.level.bounds)).toBe(true);
    expect(refreshes()).toBe(1);
  });

  it('swaps worlds so only the active one is in the scene, and reuses built worlds', async () => {
    const { worlds, stage, scene, overlay } = setup({
      marketStreet: def('marketStreet'),
      graveyardGate: def('graveyardGate', { spawn: { x: 0, z: 0, yaw: 0 } }),
    });
    const market = await worlds.build('marketStreet');
    const gate = await worlds.build('graveyardGate');

    worlds.activate('graveyardGate', stage);
    worlds.activate('marketStreet', stage);
    expect(scene.children).toEqual([market.level.root, market.lanternLights]);
    expect(overlay.children).toEqual([market.embers]);

    // "Restart level": back to Zone 1 with the same built world, nothing added twice.
    expect(worlds.activate('graveyardGate', stage)).toBe(gate);
    expect(scene.children).toEqual([gate.level.root, gate.lanternLights]);
    expect(overlay.children).toEqual([gate.embers]);

    // Activating the world that is already in the scene does not add it a second time.
    worlds.activate('graveyardGate', stage);
    expect(scene.children).toEqual([gate.level.root, gate.lanternLights]);
  });
});

describe('ZoneWorlds embers and update', () => {
  it('applies the ember resolution to built worlds and to worlds built later', async () => {
    const { worlds } = setup({ marketStreet: def('marketStreet'), graveyardGate: def('graveyardGate') });
    const market = await worlds.build('marketStreet');
    worlds.setEmberResolution(1080, 70);
    const gate = await worlds.build('graveyardGate');
    const pixels = (e: typeof market.embers): number => e.material.uniforms.uPixelsPerMeter!.value as number;
    expect(pixels(market.embers)).toBeCloseTo(pixels(gate.embers), 6);
    expect(pixels(market.embers)).toBeCloseTo(1080 / (2 * Math.tan((70 * Math.PI) / 360)), 6);
  });

  it('update does nothing before a world is active and drives the active embers after', async () => {
    const { worlds, stage } = setup({ marketStreet: def('marketStreet') });
    const viewer = new Vector3();
    expect(() => worlds.update(1, viewer)).not.toThrow();
    const world = await worlds.build('marketStreet');
    worlds.activate('marketStreet', stage);
    worlds.update(2.5, viewer);
    expect(world.embers.material.uniforms.uTime!.value).toBe(2.5);
  });
});

describe('ZoneWorlds street lamps', () => {
  const lamps = [
    [-3, 0, 1],
    [3, 0, -2],
  ] as const;

  it('builds unlit lamps into the level root, makes their poles solid and puts their pools after the lanterns', async () => {
    const { worlds } = setup({ marketStreet: def('marketStreet'), crypt: def('crypt', { streetLamps: lamps }) });
    const market = await worlds.build('marketStreet');
    const crypt = await worlds.build('crypt');
    expect(market.lamps).toBeNull();
    expect(market.pools).toBe(market.level.glowPools);
    expect(crypt.lamps?.count).toBe(2);
    expect(crypt.level.root.children).toContain(crypt.lamps!.object);
    expect(crypt.lamps!.litLevel).toBe(0);
    // The two poles are two more collider boxes than the same layout without lamps.
    const plain = await setup({ crypt: def('crypt') }).worlds.build('crypt');
    expect(crypt.colliders.boxCount).toBe(plain.colliders.boxCount + 2);
    // The lamp pools come first among the glow pools, unlit.
    expect(crypt.pools.slice(0, 2).map((p) => p.strength)).toEqual([0, 0]);
    expect(crypt.pools).toHaveLength(2 + crypt.level.glowPools.length);
  });

  it('lights the lamps of the zones in the mask over one second, and puts them out at once for a new run', async () => {
    const { worlds, stage } = setup({ crypt: def('crypt', { streetLamps: lamps }), marketStreet: def('marketStreet') });
    const crypt = await worlds.build('crypt');
    worlds.activate('crypt', stage);
    const viewer = new Vector3();
    worlds.update(10, viewer);
    // The Crypt is ZONES[2]: bit 2.
    worlds.setLampMask(1 << 2);
    worlds.update(10.5, viewer);
    expect(crypt.lamps!.litLevel).toBeCloseTo(0.5, 6);
    expect(crypt.pools[0]!.strength).toBeCloseTo(0.5, 6);
    worlds.update(11, viewer);
    worlds.update(12, viewer);
    expect(crypt.lamps!.litLevel).toBe(1);
    // The mask of another zone leaves the Crypt's lamps lit; an empty mask (a new run) puts them out at once.
    worlds.setLampMask(1 << 1);
    expect(crypt.lamps!.litLevel).toBe(1);
    worlds.setLampMask(0, true);
    expect(crypt.lamps!.litLevel).toBe(0);
    expect(crypt.pools[0]!.strength).toBe(0);
  });

  it('shows a zone that comes into the scene with its lamps as the mask says, and builds later zones with it', async () => {
    const { worlds, stage } = setup({ crypt: def('crypt', { streetLamps: lamps }), graveyardGate: def('graveyardGate') });
    worlds.setLampMask(1 << 2);
    const crypt = await worlds.build('crypt');
    // Built after the mask was set: already lit, no blend.
    expect(crypt.lamps!.litLevel).toBe(1);
    await worlds.build('graveyardGate');
    worlds.activate('crypt', stage);
    expect(crypt.lamps!.litLevel).toBe(1);
  });
});
