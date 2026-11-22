import { afterEach, describe, expect, it } from 'vitest';
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  MeshStandardMaterial,
  PerspectiveCamera,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  type BufferGeometry,
} from 'three';
import { disposeToonMaterials } from '../render/toonMaterials';
import { createTargetSet, TargetKind } from '../rules/hitscan';
import {
  BONE_PILE_SECONDS,
  COLLAPSE_SECONDS,
  CONTACT_COOLDOWN_SECONDS,
  DAZE_SECONDS,
  KNOCKBACK_DISTANCE,
  POST_REASSEMBLE_SAFE_SECONDS,
  REASSEMBLE_SECONDS,
  SKELETON_SPEED,
} from '../rules/skeletonBrain';
import { BONE_HEAP_CAPACITY, PIECES_PER_PILE } from './BoneHeaps';
import { DAZE_STAR_CAPACITY, STARS_PER_SKELETON } from './DazeStars';
import {
  MAX_SKELETONS,
  SKELETON_CLIPS,
  SKELETON_HIT_RADIUS,
  SKELETON_STAND_OFF,
  SkeletonPool,
  resolveSkeletonClips,
  type SkeletonZone,
} from './SkeletonPool';

afterEach(() => {
  disposeToonMaterials();
});

function skinnedBox(width: number, withUv = true): BufferGeometry {
  const geometry = new BoxGeometry(width, 1.5, 0.3);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Array(count).fill([1, 0, 0, 0]).flat(), 4));
  if (!withUv) geometry.deleteAttribute('uv');
  return geometry;
}

/** A rigged character like the KayKit skeleton: three parts with the atlas material, glowing eyes, one hips bone. */
function fakeCharacter(): Group {
  const root = new Group();
  const hips = new Bone();
  hips.name = 'hips';
  root.add(hips);
  const map = new Texture();
  map.name = 'skeleton_texture';
  const atlas = new MeshStandardMaterial({ map });
  for (const [i, name] of ['Arm', 'Body', 'Head'].entries()) {
    const part = new SkinnedMesh(skinnedBox(0.3 + i * 0.1), atlas);
    part.name = name;
    root.add(part);
    part.bind(new Skeleton([hips]));
  }
  const eyes = new SkinnedMesh(skinnedBox(0.1, false), new MeshStandardMaterial({ emissive: 0xffff30 }));
  eyes.name = 'Eyes';
  root.add(eyes);
  eyes.bind(new Skeleton([hips]));
  return root;
}

function sway(name: string, duration: number): AnimationClip {
  const s = Math.sin(0.25);
  const c = Math.cos(0.25);
  const track = new QuaternionKeyframeTrack('hips.quaternion', [0, duration / 2, duration], [0, 0, 0, 1, 0, s, 0, c, 0, 0, 0, 1]);
  return new AnimationClip(name, duration, [track]);
}

/** The five clips of the KayKit rig files, with their real durations. */
function fakeClips(withReassemble = true): AnimationClip[] {
  const clips = [sway('Walking_A', 1.067), sway('Hit_A', 0.667), sway('Death_A', 0.8), sway('Idle_A', 1.067), sway('Walking_B', 1)];
  if (withReassemble) clips.push(sway('Spawn_Ground', 1.3));
  return clips;
}

/** The player at the start of Market Street, looking down the street. */
function fakeViewer(): PerspectiveCamera {
  const camera = new PerspectiveCamera(70, 16 / 9, 0.1, 200);
  camera.position.set(0, 1.6, 18);
  return camera;
}

const BIG = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };

function zone(spawns: SkeletonZone['spawns']): SkeletonZone {
  return { bounds: BIG, groundHeight: () => 0, spawns };
}

interface Made {
  pool: SkeletonPool;
  viewer: PerspectiveCamera;
  smoke: number[][];
}

function make(options: { count?: number; reassemble?: boolean; spawns?: SkeletonZone['spawns'] } = {}): Made {
  const viewer = fakeViewer();
  const smoke: number[][] = [];
  const models = Array.from({ length: options.count ?? MAX_SKELETONS }, () => fakeCharacter());
  const pool = new SkeletonPool(models, fakeClips(options.reassemble ?? true), {
    viewer,
    vfx: { puffSmoke: (x, y, z) => smoke.push([x, y, z]) },
  });
  pool.setZone(zone(options.spawns ?? [[0, 0, -12]]));
  return { pool, viewer, smoke };
}

/** Runs `seconds` of simulation in small steps. */
function run(pool: SkeletonPool, seconds: number, step = 0.05): void {
  for (let t = 0; t < seconds - 1e-9; t += step) pool.update(step);
}

describe('resolveSkeletonClips', () => {
  it('finds the five clips by name', () => {
    const clips = resolveSkeletonClips(fakeClips());
    expect(clips.walk.name).toBe(SKELETON_CLIPS.walk);
    expect(clips.hit.name).toBe(SKELETON_CLIPS.hit);
    expect(clips.collapse.name).toBe(SKELETON_CLIPS.collapse);
    expect(clips.reassemble?.name).toBe(SKELETON_CLIPS.reassemble);
    expect(clips.idle.name).toBe(SKELETON_CLIPS.idle);
  });

  it('uses no reassemble clip when the file has none, and throws when another clip is missing', () => {
    expect(resolveSkeletonClips(fakeClips(false)).reassemble).toBeNull();
    expect(() => resolveSkeletonClips(fakeClips().filter((clip) => clip.name !== 'Death_A'))).toThrow(/No collapse clip/);
  });
});

describe('SkeletonPool setup', () => {
  it('makes three hidden actors with their parts merged into two draws, and one mesh each for bones and stars', () => {
    const { pool } = make();
    expect(pool.capacity).toBe(3);
    expect(pool.partsPerActor).toBe(2);
    expect(pool.activeCount).toBe(0);
    const actors = pool.object.children.filter((child) => child.name === 'skeleton-actor');
    expect(actors).toHaveLength(3);
    for (const actor of actors) expect(actor.visible).toBe(false);
    expect(pool.heaps.mesh.count).toBe(BONE_HEAP_CAPACITY);
    expect(BONE_HEAP_CAPACITY).toBe(24);
    expect(PIECES_PER_PILE).toBe(6);
    expect(pool.stars.mesh.count).toBe(DAZE_STAR_CAPACITY);
    expect(DAZE_STAR_CAPACITY).toBe(12);
    expect(STARS_PER_SKELETON).toBe(3);
  });

  it('refuses more actors than the heap and star meshes hold', () => {
    expect(() => make({ count: 5 })).toThrow(/at most 4/);
  });
});

describe('SkeletonPool spawning', () => {
  it('skips a point in view and a point under 12 m away, and takes a far point in the fog', () => {
    // (0, 4) is 14 m ahead and in view; (0, 10) is 8 m away; (0, -12) is 30 m away, deep in the fog.
    const { pool } = make({ spawns: [[0, 0, 4], [0, 0, 10], [0, 0, -12]] });
    expect(pool.spawn()).toBe(true);
    expect(pool.brains[0]).toMatchObject({ mode: 'walking', x: 0, z: -12 });
    expect(pool.activeCount).toBe(1);
  });

  it('spawns at a point behind the player once they look away', () => {
    const { pool, viewer } = make({ spawns: [[0, 0, 4]] });
    expect(pool.spawn()).toBe(false);
    viewer.rotation.y = Math.PI;
    expect(pool.spawn()).toBe(true);
    expect(pool.brains[0]).toMatchObject({ x: 0, z: 4 });
  });

  it('a forced spawn (dev stress) ignores view and distance, and never stacks two skeletons', () => {
    const { pool } = make({ spawns: [[0, 0, 4], [0, 0, 10]] });
    expect(pool.spawn(true)).toBe(true);
    expect(pool.spawn(true)).toBe(true);
    expect(pool.spawn(true)).toBe(false);
    expect(pool.brains[0]!.z).toBe(4);
    expect(pool.brains[1]!.z).toBe(10);
  });

  it('has no spawn without spawn points or a free actor', () => {
    expect(make({ spawns: [] }).pool.spawn(true)).toBe(false);
    const { pool } = make({ count: 1, spawns: [[0, 0, -12], [2, 0, -12]] });
    expect(pool.spawn()).toBe(true);
    expect(pool.spawn()).toBe(false);
  });
});

describe('SkeletonPool movement and states', () => {
  it('walks toward the player at half the player speed and shows the actor', () => {
    const { pool } = make();
    pool.spawn();
    run(pool, 1);
    expect(pool.brains[0]!.z).toBeCloseTo(-12 + SKELETON_SPEED, 1);
    const actor = pool.object.children.find((child) => child.name === 'skeleton-actor')!;
    expect(actor.visible).toBe(true);
    expect(actor.position.z).toBeCloseTo(pool.brains[0]!.z);
    // Facing the player at +Z.
    expect(actor.rotation.y).toBeCloseTo(0);
  });

  it('never walks closer than the stand-off distance to the player', () => {
    const { pool, viewer } = make({ spawns: [[0, 0, 12]] });
    pool.spawn(true);
    run(pool, 3);
    const brain = pool.brains[0]!;
    expect(Math.hypot(brain.x - viewer.position.x, brain.z - viewer.position.z)).toBeGreaterThanOrEqual(SKELETON_STAND_OFF - 1e-6);
  });

  it('is stopped by the walk bounds', () => {
    const { pool } = make({ spawns: [[0, 0, -12]] });
    pool.setZone({ bounds: { minX: -5, maxX: 5, minZ: -13, maxZ: 40 }, groundHeight: () => 0, spawns: [[0, 0, -12]] });
    pool.spawn();
    pool.hit(0);
    run(pool, 0.5);
    // Knocked back 1.5 m toward -Z, but the bounds (minus the radius) end at -12.7.
    expect(pool.brains[0]!.z).toBeGreaterThanOrEqual(-12.7 - 1e-6);
  });

  it('a hit knocks the skeleton back, dazes it with stars, and a hit never removes it', () => {
    const { pool } = make();
    pool.spawn();
    pool.brains[0]!.z = -2;
    pool.brains[0]!.x = 0;
    pool.hit(0);
    expect(pool.brains[0]!.mode).toBe('knockback');
    const before = pool.brains[0]!.z;
    run(pool, 0.25);
    expect(pool.brains[0]!.z - before).toBeCloseTo(-KNOCKBACK_DISTANCE, 1);
    expect(pool.brains[0]!.mode).toBe('dazed');
    expect(pool.stars.isShown(0)).toBe(true);
    const staying = pool.brains[0]!.z;
    run(pool, DAZE_SECONDS - 0.5);
    expect(pool.brains[0]!.z).toBeCloseTo(staying);
    run(pool, 1);
    expect(pool.brains[0]!.mode).toBe('walking');
    expect(pool.stars.isShown(0)).toBe(false);
    for (let i = 0; i < 20; i++) pool.hit(0);
    expect(pool.activeCount).toBe(1);
  });

  it('collapses into a bone pile with smoke, lets shots pass, then reassembles with smoke and a safe second', () => {
    const { pool, smoke } = make();
    pool.spawn();
    // 6 m from the player, inside the 10 m collapse radius.
    pool.brains[0]!.z = 12;
    const targets = createTargetSet();
    pool.writeTargets(targets);
    expect(targets.count).toBe(1);
    expect(targets.kind[0]).toBe(TargetKind.Skeleton);
    expect(targets.ref[0]).toBe(0);
    expect(targets.radius[0]).toBeCloseTo(SKELETON_HIT_RADIUS);
    expect(targets.answerTarget[0]).toBe(0);

    expect(pool.collapseInRange(10)).toBe(1);
    run(pool, 0.05);
    expect(smoke).toHaveLength(1);
    expect(pool.heaps.isShown(0)).toBe(true);
    run(pool, COLLAPSE_SECONDS);
    expect(pool.brains[0]!.mode).toBe('bonePile');
    targets.count = 0;
    pool.writeTargets(targets);
    expect(targets.count).toBe(0);
    // A hit on a bone pile does nothing.
    pool.hit(0);
    expect(pool.brains[0]!.mode).toBe('bonePile');
    expect(pool.heaps.isShown(0)).toBe(true);

    run(pool, BONE_PILE_SECONDS);
    expect(pool.brains[0]!.mode).toBe('reassembling');
    expect(smoke).toHaveLength(2);
    run(pool, REASSEMBLE_SECONDS);
    expect(pool.brains[0]!.mode).toBe('recovering');
    expect(pool.heaps.isShown(0)).toBe(false);
    run(pool, POST_REASSEMBLE_SAFE_SECONDS);
    expect(pool.brains[0]!.mode).toBe('walking');
    expect(pool.activeCount).toBe(1);
  });

  it('plays the fall backwards when the rig file has no reassemble clip', () => {
    const { pool } = make({ reassemble: false });
    pool.spawn();
    pool.collapseAll();
    run(pool, COLLAPSE_SECONDS + BONE_PILE_SECONDS + 0.1);
    expect(pool.brains[0]!.mode).toBe('reassembling');
    run(pool, REASSEMBLE_SECONDS + POST_REASSEMBLE_SAFE_SECONDS + 0.1);
    expect(pool.brains[0]!.mode).toBe('walking');
  });

  it('collapses only the skeletons within the radius, and collapseAll takes every one', () => {
    const { pool } = make({ spawns: [[0, 0, -12], [2, 0, -30]] });
    pool.spawn();
    pool.spawn();
    // The player stands at z 18: the first skeleton is 30 m away, the second 48 m.
    pool.brains[0]!.z = 10;
    expect(pool.collapseInRange(10)).toBe(1);
    expect(pool.brains[1]!.mode).toBe('walking');
    pool.collapseAll();
    // The third actor was never spawned.
    expect(pool.brains.map((brain) => brain.mode)).toEqual(['collapsing', 'collapsing', 'inactive']);
  });
});

describe('SkeletonPool contact and clearing', () => {
  it('counts a walking skeleton at the player once, then waits for the 1.5 s cooldown', () => {
    const { pool } = make({ spawns: [[0, 0, 18.5]] });
    pool.spawn(true);
    expect(pool.contact()).toBe(1);
    expect(pool.contact()).toBe(0);
    run(pool, CONTACT_COOLDOWN_SECONDS + 0.1);
    expect(pool.contact()).toBe(1);
  });

  it('a dazed skeleton and a bone pile never touch', () => {
    const { pool } = make({ spawns: [[0, 0, 18.5]] });
    pool.spawn(true);
    pool.hit(0);
    pool.brains[0]!.x = 0;
    pool.brains[0]!.z = 18.5;
    expect(pool.contact()).toBe(0);
    pool.collapseAll();
    expect(pool.contact()).toBe(0);
  });

  it('clearAll removes every skeleton, pile and star at once', () => {
    const { pool } = make({ spawns: [[0, 0, -12], [2, 0, -12]] });
    pool.spawn();
    pool.spawn();
    pool.hit(0);
    pool.collapseInRange(100);
    run(pool, 1);
    expect(pool.heaps.isShown(1)).toBe(true);
    pool.clearAll();
    expect(pool.activeCount).toBe(0);
    expect(pool.heaps.isShown(0)).toBe(false);
    expect(pool.heaps.isShown(1)).toBe(false);
    expect(pool.stars.isShown(0)).toBe(false);
    const actors = pool.object.children.filter((child) => child.name === 'skeleton-actor');
    for (const actor of actors) expect(actor.visible).toBe(false);
    // The actors can spawn again.
    expect(pool.spawn()).toBe(true);
  });
});
