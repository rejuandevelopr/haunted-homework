// The Lantern Blaster viewmodel (design 5.1): places the model at the bottom right of the view,
// kicks it back on every shot and flares the chamber glass. It uses only the named parts of
// `BlasterModel`, so a Blender model can replace the code built one without touching this file.
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  type Object3D,
} from 'three';
import { paletteColor } from '../render/palette';
import { CHAMBER_GLOW, type BlasterModel } from './models/blasterModel';

/** Length of the recoil on every shot (requirement 5.5). */
export const RECOIL_SECONDS = 0.12;
/** Part of the recoil spent kicking back; the rest eases back to rest. */
export const RECOIL_KICK_SECONDS = 0.025;
/** How far the kick moves the model: back toward the eye, up, and tipped up. */
export const RECOIL_BACK = 0.045;
export const RECOIL_UP = 0.012;
export const RECOIL_PITCH = 0.16;
/** Chamber glow at the top of the kick (at rest it is `CHAMBER_GLOW`). */
export const CHAMBER_FLASH = 6;

/**
 * Rest pose in camera space (meters and radians): bottom right, the barrel turned in and up a little
 * so it points toward the crosshair, like the concept `gameplay.jpg`.
 */
export const VIEWMODEL_POSE = {
  x: 0.35,
  y: -0.3,
  z: -0.86,
  pitch: 0.14,
  yaw: 0.62,
  roll: -0.18,
} as const;
/**
 * The model is scaled up and pushed back, so the near end does not swell in the perspective and the
 * side of the blaster reads, like the concept.
 */
export const VIEWMODEL_SCALE = 1.45;

/**
 * Recoil strength, 0 to 1, `t` seconds after a shot: a fast kick to 1, then an ease out back to 0
 * at `RECOIL_SECONDS`. 0 before the shot and after the recoil. Pure, allocation free.
 */
export function recoilAmount(t: number): number {
  if (!(t >= 0) || t >= RECOIL_SECONDS) return 0;
  if (t < RECOIL_KICK_SECONDS) return t / RECOIL_KICK_SECONDS;
  const u = 1 - (t - RECOIL_KICK_SECONDS) / (RECOIL_SECONDS - RECOIL_KICK_SECONDS);
  return u * u;
}

/** The world lights the viewmodel copies every frame, so it is lit like the street around it. */
export interface ViewmodelLights {
  readonly hemisphere: HemisphereLight;
  readonly keyLight: DirectionalLight;
}

export class Blaster {
  /** Add this to the viewmodel scene. It holds the camera rig and the viewmodel's own lights. */
  readonly object = new Group();

  private readonly rig = new Group();
  private readonly hemisphere = new HemisphereLight(paletteColor('dusk-teal'), paletteColor('stone-blue'), 1);
  private readonly keyLight = new DirectionalLight(paletteColor('moonlight'), 1);
  /** Seconds since the last shot. Starts past the recoil, so the model rests. */
  private sinceShot = RECOIL_SECONDS;
  private glow = -1;

  constructor(
    private readonly camera: Object3D,
    private readonly model: BlasterModel,
    private readonly worldLights: ViewmodelLights | null = null,
  ) {
    this.object.name = 'viewmodel';
    this.keyLight.position.set(-0.4, 1, 0.3);
    this.keyLight.castShadow = false;
    model.root.scale.setScalar(VIEWMODEL_SCALE);
    this.rig.add(model.root);
    this.object.add(this.rig, this.hemisphere, this.keyLight);
    this.update(0);
  }

  get visible(): boolean {
    return this.object.visible;
  }

  /** The viewmodel shows only while a run is on screen. */
  setVisible(visible: boolean): void {
    this.object.visible = visible;
  }

  /** Starts the recoil and the chamber flare of one shot. */
  recoil(): void {
    this.sinceShot = 0;
  }

  /** Follows the camera, plays the recoil and copies the world lights. Real time. Allocation free. */
  update(realDt: number): void {
    if (realDt > 0 && this.sinceShot < RECOIL_SECONDS) this.sinceShot += realDt;
    const kick = recoilAmount(this.sinceShot);

    const { root, chambers } = this.model;
    root.position.set(VIEWMODEL_POSE.x, VIEWMODEL_POSE.y + RECOIL_UP * kick, VIEWMODEL_POSE.z + RECOIL_BACK * kick);
    root.rotation.set(VIEWMODEL_POSE.pitch + RECOIL_PITCH * kick, VIEWMODEL_POSE.yaw, VIEWMODEL_POSE.roll);

    const glow = CHAMBER_GLOW + (CHAMBER_FLASH - CHAMBER_GLOW) * kick;
    if (glow !== this.glow) {
      this.glow = glow;
      for (let i = 0; i < chambers.length; i += 1) {
        const material = chambers[i]!.material as unknown as { emissiveIntensity?: number };
        if (typeof material.emissiveIntensity === 'number') material.emissiveIntensity = glow;
      }
    }

    // The camera has no parent, so its position and rotation are world space.
    this.rig.position.copy(this.camera.position);
    this.rig.quaternion.copy(this.camera.quaternion);

    const world = this.worldLights;
    if (world) {
      this.hemisphere.color.copy(world.hemisphere.color);
      this.hemisphere.groundColor.copy(world.hemisphere.groundColor);
      this.hemisphere.intensity = world.hemisphere.intensity;
      this.keyLight.color.copy(world.keyLight.color);
      this.keyLight.intensity = world.keyLight.intensity;
      // Same direction as the moon or sun: the viewmodel light's target stays at the origin.
      this.keyLight.position.copy(world.keyLight.position).sub(world.keyLight.target.position);
    }
  }

  /** Seconds since the last shot (for tests). */
  get secondsSinceShot(): number {
    return this.sinceShot;
  }
}
