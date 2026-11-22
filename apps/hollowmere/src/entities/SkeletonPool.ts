// The skeletons of Market Street, The Crypt and the Bell Tower (design 5.8, requirement 10): three KayKit
// Skeleton_Minion actors made once at load and reused for the whole run. The rules live in
// `rules/skeletonBrain.ts` (one mutable brain per actor, stepped in place) and `rules/enemyDirector.ts`; this
// view moves each actor through its `CapsuleBody` (so walls and props stop it, requirement 10.11), plays its
// clips, draws its bone heap and daze stars, and writes its shootable sphere into the target set.
//
// `spawn`, `hit`, `collapseAll`, `clearAll` and `setZone` run on events and may allocate. `update`,
// `writeTargets`, `contact` and `collapseInRange` run every frame and allocate nothing (requirement 10.13):
// activating a skeleton sets its brain, position and animation weights.
import {
  AnimationMixer,
  Frustum,
  Group,
  LoopOnce,
  LoopRepeat,
  Matrix4,
  Sphere,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import type { AssetLoader } from '../core/AssetLoader';
import type { Vec3 } from '../level/layout';
import { farEnough } from '../rules/enemyDirector';
import { MAX_TARGETS, TargetKind, type TargetSet } from '../rules/hitscan';
import {
  COLLAPSE_SECONDS,
  REASSEMBLE_SECONDS,
  SKELETON_HEIGHT,
  SKELETON_RADIUS,
  canDamage,
  collapseInRange,
  createBrain,
  hit as hitBrain,
  isShootable,
  registerContact,
  spawn as spawnBrain,
  step as stepBrain,
  touchesPlayer,
  zoneCleared,
  type SkeletonBrain,
  type SkeletonMode,
  type StepOut,
} from '../rules/skeletonBrain';
import { BoneHeaps, BONE_HEAP_ACTORS } from './BoneHeaps';
import { CapsuleBody, type CapsuleWorld } from './CapsuleBody';
import { fitSkinnedBounds, findClip, mergeSkinnedParts, prepareCharacter } from './characterModel';
import { DazeStars, DAZE_STAR_ACTORS } from './DazeStars';
import { GROUND_FOLLOW, PLAYER_RADIUS, dampFactor, type WalkBounds } from './playerMath';

/** Skeletons in the pool (4 in the SHOULD tier). */
export const MAX_SKELETONS = 3;

/**
 * The clips of the KayKit Rig_Medium files, checked by name when the pool is built. `walk` comes from
 * `anim_movement`, the rest from `anim_general`. `reassemble` falls back to the collapse clip played
 * backwards when the file has no such clip. Checked against the files: `Spawn_Ground` is a 1.3 s rise from
 * the ground, `Death_A` a 0.8 s fall, `Hit_A` a 0.67 s flinch. The pool plays the fall in 0.4 s and the
 * rise in 1 s, to match the brain's `COLLAPSE_SECONDS` and `REASSEMBLE_SECONDS`.
 */
export const SKELETON_CLIPS = {
  walk: 'Walking_A',
  hit: 'Hit_A',
  collapse: 'Death_A',
  reassemble: 'Spawn_Ground',
  idle: 'Idle_A',
} as const;

/** The model stands about 2 m tall; 0.85 makes it about player height (as the look test skeleton did). */
export const SKELETON_SCALE = 0.85;
/** Hit sphere at chest height, a little wider than the body, so a near miss still lands (requirement 10.4). */
export const SKELETON_HIT_RADIUS = 0.55;
export const SKELETON_CHEST = 1.0;
/** Where the daze stars circle, above the head. */
export const SKELETON_HEAD_TOP = 2.05;
/** Skeletons never walk closer than this to the player's feet: the camera stays clear of them. */
export const SKELETON_STAND_OFF = 0.7;
/**
 * A spawn point in view and nearer than this is skipped. Farther points lie in thick fog (at 26 m the night
 * fog hides about 80 percent of a skeleton), so a skeleton that appears there does not pop in on screen.
 */
export const SPAWN_VISIBLE_DISTANCE = 26;
/** Two skeletons never spawn closer than this. */
const SPAWN_SPACING = 1;
/** How fast the animation weights follow the mode (1/s). */
const BLEND_RATE = 14;
/** The pile falls from this high, in meters, when a skeleton collapses. */
const PILE_DROP = 0.9;
/** The pile rises this high, in meters, while it goes back together. */
const PILE_RISE = 0.7;
/** Height of the smoke puff above the feet. */
const SMOKE_HEIGHT = 0.5;

/** Indexes of an actor's actions. */
const WALK = 0;
const HIT = 1;
const COLLAPSE = 2;
const REASSEMBLE = 3;
const IDLE = 4;
const ACTION_COUNT = 5;

/** The clips an actor plays, found by name. */
export interface SkeletonClips {
  readonly walk: AnimationClip;
  readonly hit: AnimationClip;
  readonly collapse: AnimationClip;
  /** Null when the rig file has no reassemble clip: the collapse clip then plays backwards. */
  readonly reassemble: AnimationClip | null;
  readonly idle: AnimationClip;
}

/** Looks the clips up by name in `clips` (the movement and general clips together). Throws when one is missing. */
export function resolveSkeletonClips(clips: readonly AnimationClip[]): SkeletonClips {
  return {
    walk: findClip(clips, SKELETON_CLIPS.walk, /walk/i, 'walk clip'),
    hit: findClip(clips, SKELETON_CLIPS.hit, /hit/i, 'hit clip'),
    collapse: findClip(clips, SKELETON_CLIPS.collapse, /death/i, 'collapse clip'),
    reassemble: clips.find((clip) => clip.name === SKELETON_CLIPS.reassemble) ?? null,
    idle: findClip(clips, SKELETON_CLIPS.idle, /idle/i, 'idle clip'),
  };
}

/** What a zone gives the pool: its colliders, walk bounds, floor and spawn points. */
export interface SkeletonZone {
  readonly bvh?: MeshBVH;
  readonly bounds: WalkBounds;
  readonly groundHeight: (x: number, z: number) => number;
  readonly spawns: readonly Vec3[];
}

export interface SkeletonPoolOptions {
  /** The player's camera: its position is the player, and its frustum decides what is in view. */
  readonly viewer: PerspectiveCamera;
  /** Puffy smoke on collapse and reassembly (`Vfx`). */
  readonly vfx?: { puffSmoke(x: number, y: number, z: number): void };
  /** Actors to make. Default `MAX_SKELETONS`. */
  readonly count?: number;
}

interface Actor {
  readonly root: Group;
  readonly mixer: AnimationMixer;
  readonly actions: readonly AnimationAction[];
  readonly weights: Float32Array;
  readonly body: CapsuleBody;
  readonly brain: SkeletonBrain;
  /** The mode the visuals were last set up for. */
  lastMode: SkeletonMode;
  /** A hit on a skeleton that is already knocked back restarts the flinch. */
  retrigger: boolean;
  yaw: number;
  feetY: number;
}

const FLAT_GROUND = (): number => 0;
const LARGE_BOUNDS: WalkBounds = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };

export class SkeletonPool {
  /** Add this to the scene: the actors and their bone heaps. */
  readonly object = new Group();
  /** Add this to the overlay scene. */
  readonly stars: DazeStars;
  readonly heaps: BoneHeaps;
  /** The brains, one per actor, in actor order. The rules step them in place. */
  readonly brains: SkeletonBrain[] = [];
  /** Draw calls one actor adds to a pass: the skinned meshes left after merging parts. */
  readonly partsPerActor: number;

  private readonly actors: Actor[] = [];
  private readonly viewer: PerspectiveCamera;
  private readonly vfx: SkeletonPoolOptions['vfx'];
  private readonly out: StepOut = { moveX: 0, moveZ: 0 };
  private readonly clips: SkeletonClips;
  private readonly collapseScale: number;
  private readonly reassembleScale: number;
  private spawns: readonly Vec3[] = [];
  private spawnCursor = 0;
  private ground: (x: number, z: number) => number = FLAT_GROUND;
  private time = 0;

  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly sphere = new Sphere();

  /**
   * @param models One clone per actor (see `AssetLoader.instantiate`). Their materials become toon materials.
   * @param clips The Rig_Medium movement and general clips together.
   */
  constructor(models: readonly Object3D[], clips: readonly AnimationClip[], options: SkeletonPoolOptions) {
    if (models.length > BONE_HEAP_ACTORS || models.length > DAZE_STAR_ACTORS) {
      throw new Error(`The skeleton pool holds at most ${Math.min(BONE_HEAP_ACTORS, DAZE_STAR_ACTORS)} actors.`);
    }
    this.viewer = options.viewer;
    this.vfx = options.vfx;
    this.clips = resolveSkeletonClips(clips);
    this.collapseScale = this.clips.collapse.duration / COLLAPSE_SECONDS;
    this.reassembleScale = (this.clips.reassemble ?? this.clips.collapse).duration / REASSEMBLE_SECONDS;
    this.object.name = 'skeleton-pool';
    this.heaps = new BoneHeaps();
    this.stars = new DazeStars();
    this.object.add(this.heaps.mesh);

    let parts = 0;
    for (const model of models) {
      const actor = this.makeActor(model);
      parts = skinnedCount(model);
      this.actors.push(actor);
      this.brains.push(actor.brain);
      this.object.add(actor.root);
    }
    this.partsPerActor = parts;
  }

  /** Loads the model once per actor and the two rig files, and builds the pool. */
  static async load(assets: AssetLoader, options: SkeletonPoolOptions): Promise<SkeletonPool> {
    const count = options.count ?? MAX_SKELETONS;
    const [models, movement, general] = await Promise.all([
      Promise.all(Array.from({ length: count }, () => assets.instantiate('skeleton'))),
      assets.load('anim_movement'),
      assets.load('anim_general'),
    ]);
    return new SkeletonPool(models, [...movement.animations, ...general.animations], options);
  }

  /** Actors in the pool. */
  get capacity(): number {
    return this.actors.length;
  }

  /** Skeletons in the zone now: walking, dazed, bone piles and all the others, never the inactive ones. */
  get activeCount(): number {
    let n = 0;
    for (let i = 0; i < this.brains.length; i++) if (this.brains[i]!.mode !== 'inactive') n += 1;
    return n;
  }

  /** The zone changed: its colliders, walk bounds, floor and spawn points. Event time. */
  setZone(zone: SkeletonZone): void {
    this.spawns = zone.spawns;
    this.spawnCursor = 0;
    this.ground = zone.groundHeight;
    const world: CapsuleWorld = zone.bvh ? { bvh: zone.bvh, bounds: zone.bounds } : { bounds: zone.bounds };
    for (const actor of this.actors) actor.body.setWorld(world);
  }

  /**
   * Puts one inactive skeleton into the zone at the next spawn point that is 12 m or more from the player
   * and out of view (design 3.5), walking toward the player. `force` (dev stress only) skips the distance and
   * view tests. Returns false when no skeleton is free or no point fits. Event time.
   */
  spawn(force = false): boolean {
    const slot = this.actors.findIndex((actor) => actor.brain.mode === 'inactive');
    const n = this.spawns.length;
    if (slot < 0 || n === 0) return false;
    const player = this.viewer.position;
    if (!force) this.updateFrustum();
    for (let k = 0; k < n; k++) {
      const index = (this.spawnCursor + k) % n;
      const point = this.spawns[index]!;
      const x = point[0];
      const z = point[2];
      if (!force && (!farEnough(player.x, player.z, x, z) || this.inView(x, z))) continue;
      if (this.occupied(x, z)) continue;
      this.spawnCursor = (index + 1) % n;
      this.place(this.actors[slot]!, x, z);
      return true;
    }
    return false;
  }

  /**
   * Moves, animates and draws every skeleton for `simDt` simulation seconds. The brain says where it wants to
   * go, the capsule stops it at walls and props, and the player is never walked into. Allocation free.
   */
  update(simDt: number): void {
    const px = this.viewer.position.x;
    const pz = this.viewer.position.z;
    this.time += simDt;
    for (let i = 0; i < this.actors.length; i++) {
      const actor = this.actors[i]!;
      const brain = actor.brain;
      if (brain.mode === 'inactive') {
        if (actor.lastMode !== 'inactive') this.deactivate(i, actor);
        continue;
      }
      this.move(actor, simDt, px, pz);
      this.animate(i, actor, simDt, px, pz);
    }
    this.heaps.commit();
    this.stars.commit();
  }

  /** Appends the hit sphere of every skeleton a shot can hit (not bone piles, not collapsing ones). Allocation free. */
  writeTargets(set: TargetSet): void {
    for (let i = 0; i < this.actors.length; i++) {
      const actor = this.actors[i]!;
      if (!isShootable(actor.brain)) continue;
      const t = set.count;
      if (t >= MAX_TARGETS) return;
      set.x[t] = actor.brain.x;
      set.y[t] = actor.feetY + SKELETON_CHEST;
      set.z[t] = actor.brain.z;
      set.radius[t] = SKELETON_HIT_RADIUS;
      set.kind[t] = TargetKind.Skeleton;
      set.ref[t] = i;
      set.answerTarget[t] = 0;
      set.onScreen[t] = 0;
      set.screenX[t] = 0;
      set.count = t + 1;
    }
  }

  /** A blaster shot hit skeleton `ref`: knockback away from the player and the daze (requirements 10.4, 10.5). */
  hit(ref: number): void {
    const actor = this.actors[ref];
    if (actor === undefined || !isShootable(actor.brain)) return;
    hitBrain(actor.brain, this.viewer.position.x, this.viewer.position.z);
    actor.retrigger = true;
  }

  /**
   * Counts the skeletons that touch the player and may hurt (walking, cooldown over), and starts the
   * 1.5 s cooldown of each (requirement 10.3). Allocation free.
   */
  contact(): number {
    const px = this.viewer.position.x;
    const pz = this.viewer.position.z;
    let hits = 0;
    for (let i = 0; i < this.brains.length; i++) {
      const brain = this.brains[i]!;
      if (!canDamage(brain) || !touchesPlayer(brain, px, pz, PLAYER_RADIUS)) continue;
      registerContact(brain);
      hits += 1;
    }
    return hits;
  }

  /** Collapses every skeleton within `radius` of the player (requirement 10.8). Returns how many collapsed. */
  collapseInRange(radius: number): number {
    return collapseInRange(this.brains, this.viewer.position.x, this.viewer.position.z, radius);
  }

  /** Collapses every skeleton of the zone, however far (requirement 10.12). */
  collapseAll(): void {
    collapseInRange(this.brains, this.viewer.position.x, this.viewer.position.z, Infinity);
  }

  /** Removes every skeleton and bone pile at once: the zone is cleared, a new run starts, or back to the title. */
  clearAll(): void {
    for (let i = 0; i < this.actors.length; i++) {
      const actor = this.actors[i]!;
      zoneCleared(actor.brain);
      this.deactivate(i, actor);
    }
    this.heaps.commit();
    this.stars.commit();
  }

  /**
   * Shows every actor, bone heap and star for one shader compile pass (`true`), so the first skeleton does not
   * stall the frame it spawns in. `false` puts things back: only active skeletons and shown heaps draw.
   */
  showForCompile(show: boolean): void {
    for (const actor of this.actors) actor.root.visible = show || actor.brain.mode !== 'inactive';
    this.heaps.forceVisible(show);
    this.stars.forceVisible(show);
  }

  dispose(): void {
    this.heaps.dispose();
    this.stars.dispose();
    for (const actor of this.actors) actor.mixer.stopAllAction();
  }

  private makeActor(model: Object3D): Actor {
    prepareCharacter(model, 'skeleton');
    mergeSkinnedParts(model);
    const root = new Group();
    root.name = 'skeleton-actor';
    root.add(model);
    root.scale.setScalar(SKELETON_SCALE);
    root.visible = false;

    const mixer = new AnimationMixer(model);
    const { clips } = this;
    const actions: AnimationAction[] = [];
    actions[WALK] = mixer.clipAction(clips.walk);
    actions[HIT] = mixer.clipAction(clips.hit);
    actions[COLLAPSE] = mixer.clipAction(clips.collapse);
    actions[REASSEMBLE] = clips.reassemble ? mixer.clipAction(clips.reassemble) : actions[COLLAPSE];
    actions[IDLE] = mixer.clipAction(clips.idle);
    for (const index of [HIT, COLLAPSE, REASSEMBLE]) {
      const action = actions[index]!;
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    for (const index of [WALK, IDLE]) actions[index]!.setLoop(LoopRepeat, Infinity);
    actions[HIT]!.timeScale = 1;
    actions[REASSEMBLE]!.timeScale = this.reassembleScale;
    actions[COLLAPSE]!.timeScale = this.collapseScale;
    for (const action of new Set(actions)) {
      action.play();
      action.setEffectiveWeight(0);
    }
    // Pose the rig, then fit the culling spheres to that pose.
    mixer.update(0);
    root.updateMatrixWorld(true);
    fitSkinnedBounds(model);

    return {
      root,
      mixer,
      actions,
      weights: new Float32Array(ACTION_COUNT),
      body: new CapsuleBody(SKELETON_RADIUS, SKELETON_HEIGHT, { bounds: LARGE_BOUNDS }),
      brain: createBrain(),
      lastMode: 'inactive',
      retrigger: false,
      yaw: 0,
      feetY: 0,
    };
  }

  /** Starts a skeleton at (x, z), facing the player. */
  private place(actor: Actor, x: number, z: number): void {
    const { body, brain } = actor;
    spawnBrain(brain, x, z);
    body.place(x, z);
    body.feetY = this.ground(body.x, body.z);
    body.collide();
    brain.x = body.x;
    brain.z = body.z;
    actor.feetY = body.feetY;
    actor.yaw = Math.atan2(this.viewer.position.x - brain.x, this.viewer.position.z - brain.z);
    actor.lastMode = 'inactive';
    actor.retrigger = false;
    actor.root.visible = true;
    actor.root.position.set(brain.x, actor.feetY, brain.z);
    actor.root.rotation.y = actor.yaw;
  }

  /** Walks or is pushed through the capsule, keeps clear of the player, and follows the floor. */
  private move(actor: Actor, simDt: number, px: number, pz: number): void {
    const { brain, body } = actor;
    stepBrain(brain, simDt, px, pz, this.out);
    body.x = brain.x;
    body.z = brain.z;
    const target = this.ground(body.x, body.z);
    const diff = target - actor.feetY;
    actor.feetY = Math.abs(diff) < 1e-4 ? target : actor.feetY + diff * dampFactor(GROUND_FOLLOW, simDt);
    body.feetY = actor.feetY;
    body.moveBy(this.out.moveX, this.out.moveZ);
    if (isShootable(brain)) {
      const dx = body.x - px;
      const dz = body.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < SKELETON_STAND_OFF * SKELETON_STAND_OFF && d2 > 1e-10) {
        const d = Math.sqrt(d2);
        body.x = px + (dx / d) * SKELETON_STAND_OFF;
        body.z = pz + (dz / d) * SKELETON_STAND_OFF;
        body.collide();
      }
    }
    brain.x = body.x;
    brain.z = body.z;
  }

  /** Sets up the clips on a mode change, blends the weights, advances the mixer, and draws the heap and stars. */
  private animate(index: number, actor: Actor, simDt: number, px: number, pz: number): void {
    const brain = actor.brain;
    const mode = brain.mode;
    if (mode !== actor.lastMode || actor.retrigger) {
      this.enterMode(index, actor, mode);
      actor.lastMode = mode;
      actor.retrigger = false;
    }

    // Face the player while it can still turn to look; a collapsed skeleton keeps its heading.
    if (mode === 'walking' || mode === 'recovering' || mode === 'knockback' || mode === 'dazed') {
      actor.yaw = Math.atan2(px - brain.x, pz - brain.z);
    }
    actor.root.position.set(brain.x, actor.feetY, brain.z);
    actor.root.rotation.y = actor.yaw;

    const wanted = clipFor(mode, this.clips.reassemble !== null);
    const follow = dampFactor(BLEND_RATE, simDt);
    const { weights, actions } = actor;
    for (let i = 0; i < ACTION_COUNT; i++) {
      weights[i] = weights[i]! + ((i === wanted ? 1 : 0) - weights[i]!) * follow;
    }
    // A fallback reassembly shares the collapse action (`clipFor` then names the collapse slot), so the
    // unused reassemble slot must not overwrite its weight.
    const shared = actions[REASSEMBLE] === actions[COLLAPSE];
    for (let i = 0; i < ACTION_COUNT; i++) {
      if (shared && i === REASSEMBLE) continue;
      actions[i]!.setEffectiveWeight(weights[i]!);
    }
    actor.mixer.update(simDt);

    // Bone heap and daze stars.
    switch (mode) {
      case 'collapsing': {
        const fall = Math.max(0, brain.timer / COLLAPSE_SECONDS);
        this.heaps.set(index, brain.x, actor.feetY, brain.z, PILE_DROP * fall * fall, 1);
        this.stars.hide(index);
        break;
      }
      case 'bonePile':
        // Static: written once when the pile settles (`enterMode`).
        this.stars.hide(index);
        break;
      case 'reassembling': {
        const rise = 1 - Math.max(0, brain.timer / REASSEMBLE_SECONDS);
        this.heaps.set(index, brain.x, actor.feetY, brain.z, PILE_RISE * rise, 1 - rise);
        this.stars.hide(index);
        break;
      }
      case 'knockback':
      case 'dazed':
        this.heaps.hide(index);
        this.stars.set(index, brain.x, actor.feetY + SKELETON_HEAD_TOP, brain.z, this.time, this.viewer.quaternion);
        break;
      default:
        this.heaps.hide(index);
        this.stars.hide(index);
    }
  }

  /** Mode change: restart the one shot clips, snap a fresh actor to its clip, and puff smoke. Event time. */
  private enterMode(index: number, actor: Actor, mode: SkeletonMode): void {
    const { actions, weights } = actor;
    const fresh = actor.lastMode === 'inactive';
    switch (mode) {
      case 'walking':
        if (fresh) actions[WALK]!.time = (Math.random() * this.clips.walk.duration) % this.clips.walk.duration;
        break;
      case 'knockback':
        actions[HIT]!.reset().play();
        break;
      case 'collapsing': {
        const collapse = actions[COLLAPSE]!;
        collapse.timeScale = this.collapseScale;
        collapse.reset().play();
        this.vfx?.puffSmoke(actor.brain.x, actor.feetY + SMOKE_HEIGHT, actor.brain.z);
        break;
      }
      case 'bonePile':
        this.heaps.set(index, actor.brain.x, actor.feetY, actor.brain.z, 0, 1);
        break;
      case 'reassembling': {
        if (this.clips.reassemble !== null) {
          actions[REASSEMBLE]!.reset().play();
        } else {
          // No reassemble clip: the fall played backwards, from the last frame to the first.
          const collapse = actions[COLLAPSE]!;
          collapse.timeScale = -this.collapseScale;
          collapse.reset().play();
          collapse.time = this.clips.collapse.duration;
        }
        this.vfx?.puffSmoke(actor.brain.x, actor.feetY + SMOKE_HEIGHT, actor.brain.z);
        break;
      }
      default:
        break;
    }
    if (fresh) {
      const wanted = clipFor(mode, this.clips.reassemble !== null);
      for (let i = 0; i < ACTION_COUNT; i++) weights[i] = i === wanted ? 1 : 0;
    }
  }

  /** Hides an actor that left the zone, with its heap and stars. */
  private deactivate(index: number, actor: Actor): void {
    actor.root.visible = false;
    actor.lastMode = 'inactive';
    actor.retrigger = false;
    this.heaps.hide(index);
    this.stars.hide(index);
  }

  private updateFrustum(): void {
    const camera = this.viewer;
    camera.updateMatrixWorld();
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection);
  }

  /** True when a skeleton at (x, z) would be seen: inside the view and not deep in the fog. */
  private inView(x: number, z: number): boolean {
    const player = this.viewer.position;
    const dx = x - player.x;
    const dz = z - player.z;
    if (dx * dx + dz * dz >= SPAWN_VISIBLE_DISTANCE * SPAWN_VISIBLE_DISTANCE) return false;
    this.sphere.center.set(x, this.ground(x, z) + SKELETON_CHEST, z);
    this.sphere.radius = SKELETON_HEIGHT * 0.6;
    return this.frustum.intersectsSphere(this.sphere);
  }

  /** True when another skeleton stands within `SPAWN_SPACING` of (x, z). */
  private occupied(x: number, z: number): boolean {
    for (let i = 0; i < this.brains.length; i++) {
      const brain = this.brains[i]!;
      if (brain.mode === 'inactive') continue;
      const dx = brain.x - x;
      const dz = brain.z - z;
      if (dx * dx + dz * dz < SPAWN_SPACING * SPAWN_SPACING) return true;
    }
    return false;
  }
}

/** Skinned meshes (draw calls per pass) left in a model. */
function skinnedCount(model: Object3D): number {
  let n = 0;
  model.traverse((object) => {
    if ((object as { isSkinnedMesh?: boolean }).isSkinnedMesh === true) n += 1;
  });
  return n;
}

/** The action a mode plays, or -1 for none. */
function clipFor(mode: SkeletonMode, hasReassembleClip: boolean): number {
  switch (mode) {
    case 'walking':
    case 'recovering':
      return WALK;
    case 'knockback':
      return HIT;
    case 'dazed':
      return IDLE;
    case 'collapsing':
    case 'bonePile':
      return COLLAPSE;
    case 'reassembling':
      return hasReassembleClip ? REASSEMBLE : COLLAPSE;
    default:
      return -1;
  }
}
