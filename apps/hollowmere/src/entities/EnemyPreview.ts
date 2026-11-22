import {
  AnimationMixer,
  Group,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
} from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { KitKey } from '../level/kitRegistry';
import type { Vec3 } from '../level/layout';
import { ENEMY_EYE_GLOW, SKINNED_BOUNDS_PADDING, findClip, fitSkinnedBounds, prepareCharacter } from './characterModel';

/**
 * Look test enemy (look-test requirement 5): one KayKit skeleton standing in the
 * street, playing its idle loop. No AI, no damage: it only shows how characters
 * sit in the world. The model is cloned with its own skeleton, converted to the
 * shared toon material, and animated by one AnimationMixer. The shared character
 * setup lives in `characterModel.ts`, which the `SkeletonPool` uses too.
 */

export { ENEMY_EYE_GLOW, SKINNED_BOUNDS_PADDING };

export interface EnemyPreviewOptions {
  /** Character kit key. */
  readonly kit: KitKey;
  /** Kit key of the animation file whose clips drive the character's rig. */
  readonly clips: KitKey;
  /** Name of the idle clip. Falls back to any clip named like "idle". */
  readonly idleClip: string;
  /** Feet position, meters. */
  readonly pos: Vec3;
  /** Turn around +Y, radians. 0 faces +Z, toward the spawn. */
  readonly rotY: number;
  readonly scale: number;
}

/**
 * The look test skeleton: 7 m in front of the spawn, a little right of the middle,
 * inside the pool of the first wall lantern (right side, z 13.5; its point light is
 * about 3.5 m away), so the look test shows a character under lantern light (the
 * character rim rule in toonMaterials.ts). Turned a little toward the lantern and
 * the spawn, so its silhouette reads in three quarter view against the misty street.
 */
export const SKELETON_PREVIEW: EnemyPreviewOptions = {
  kit: 'skeleton',
  clips: 'anim_general',
  idleClip: 'Idle_A',
  pos: [0.9, 0, 11],
  rotY: 0.35,
  // The KayKit rig stands about 2 m tall; 0.85 makes it about player height.
  scale: 0.85,
};

/** The clip named `preferred`, else the first clip whose name contains "idle". Throws if there is none. */
export function findIdleClip(clips: readonly AnimationClip[], preferred: string): AnimationClip {
  return findClip(clips, preferred, /idle/i, 'idle clip');
}

export class EnemyPreview extends Group {
  readonly mixer: AnimationMixer;
  readonly idle: AnimationAction;

  /**
   * @param model A clone of the character scene (see `AssetLoader.instantiate`). Its
   *   materials are replaced by toon materials.
   * @param clips Animation clips for the character's rig.
   */
  constructor(model: Object3D, clips: readonly AnimationClip[], options: EnemyPreviewOptions = SKELETON_PREVIEW) {
    super();
    this.name = `enemy:${options.kit}`;
    prepareCharacter(model, options.kit);
    this.add(model);
    this.position.set(...options.pos);
    this.rotation.y = options.rotY;
    this.scale.setScalar(options.scale);

    this.mixer = new AnimationMixer(model);
    this.idle = this.mixer.clipAction(findIdleClip(clips, options.idleClip));
    this.idle.play();
    // Pose the rig before the first frame, then fit the culling spheres to that pose.
    this.mixer.update(0);
    this.updateMatrixWorld(true);
    fitSkinnedBounds(model);
  }

  /** Advances the idle loop. Allocation free, safe to call every frame. */
  update(delta: number): void {
    this.mixer.update(delta);
  }

  /** Loads the character and its clips (in parallel) and builds the preview. */
  static async load(assets: AssetLoader, options: EnemyPreviewOptions = SKELETON_PREVIEW): Promise<EnemyPreview> {
    const [model, clips] = await Promise.all([assets.instantiate(options.kit), assets.load(options.clips)]);
    return new EnemyPreview(model, clips.animations, options);
  }
}
