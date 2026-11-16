import {
  AnimationMixer,
  Group,
  type AnimationAction,
  type AnimationClip,
  type Material,
  type Mesh,
  type Object3D,
  type SkinnedMesh,
} from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { getKitEntry, type KitKey } from '../level/kitRegistry';
import type { Vec3 } from '../level/layout';
import { toonify } from '../render/toonMaterials';

/**
 * Look test enemy (look-test requirement 5): one KayKit skeleton standing in the
 * street, playing its idle loop. No AI, no damage: it only shows how characters
 * sit in the world. The model is cloned with its own skeleton, converted to the
 * shared toon material, and animated by one AnimationMixer.
 */

/** Emissive strength of the glowing eyes: above the bloom threshold, so they glow in the dark. */
export const ENEMY_EYE_GLOW = 2.2;

/** Bounding spheres are taken in the first idle pose and padded, so the idle sway never culls a limb. */
export const SKINNED_BOUNDS_PADDING = 1.25;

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
  const clip = clips.find((c) => c.name === preferred) ?? clips.find((c) => /idle/i.test(c.name));
  if (!clip) {
    throw new Error(`No idle clip ("${preferred}") among: ${clips.map((c) => c.name).join(', ') || 'none'}`);
  }
  return clip;
}

function isMesh(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true;
}

function materialsOf(mesh: Mesh): Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/** Raises the emissive strength of glowing source materials (the eyes) before they are converted. */
function boostGlow(model: Object3D): void {
  model.traverse((object) => {
    if (!isMesh(object)) return;
    for (const material of materialsOf(object)) {
      const m = material as Material & { emissive?: { getHex(): number }; emissiveIntensity?: number };
      if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = ENEMY_EYE_GLOW;
    }
  });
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
    const { remap, meshRemap } = getKitEntry(options.kit);
    boostGlow(model);
    // Character materials: lantern light never tints the bones, it only draws a warm rim.
    toonify(model, { character: true, ...(remap ? { remap } : {}), ...(meshRemap ? { meshRemap } : {}) });
    model.traverse((object) => {
      if (!isMesh(object)) return;
      object.castShadow = true;
      object.receiveShadow = true;
    });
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
    model.traverse((object) => {
      const skinned = object as SkinnedMesh;
      if (skinned.isSkinnedMesh !== true) return;
      skinned.skeleton.update();
      skinned.computeBoundingSphere();
      if (skinned.boundingSphere) skinned.boundingSphere.radius *= SKINNED_BOUNDS_PADDING;
    });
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
