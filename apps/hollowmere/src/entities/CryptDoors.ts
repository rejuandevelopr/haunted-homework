// The openings of the Crypt (design 3.6, requirements 15.4 and 15.6): the order door, the match door, the
// numeric altar and the exit to the Bell Tower. A station that opens shows it:
//   - a door slab sinks into the floor over `DOOR_OPEN_SECONDS` and a warm glow stands in the doorway,
//   - the altar has no slab, so the warm glow lights up the stele behind its keypad.
// The glow is one pumpkin plate with a candle emissive on the shared toon material, hidden while closed
// (warm light only from candles and lanterns, art-style.md). Everything is built once with the Crypt world;
// `update` runs on simulation time and writes in place, so it allocates nothing.
import {
  DataTexture,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  type Material,
  type Object3D,
} from 'three';
import type { BuiltDoor, DoorId, DoorPlacement } from '../level/doorSlabs';
import { PALETTE } from '../render/palette';
import type { StationId } from '../rules/crypt';

/** What can open in the Crypt: the three stations and the exit. */
export type CryptOpening = StationId | 'exit';

/** Every opening, in walking order. */
export const CRYPT_OPENINGS: readonly CryptOpening[] = ['orderDoor', 'matchDoor', 'numericAltar', 'exit'];

/** Seconds a door slab takes to sink out of the doorway. */
export const DOOR_OPEN_SECONDS = 0.9;

/** The slab sinks this far past its own height, so its top is below the floor. */
const SINK_MARGIN = 0.15;

/** The glow plate stands this far in front of the wall face, behind the slab (the slab starts 0.04 m out). */
const GLOW_OFFSET = 0.02;

/** The glow behind the altar keypad: size and the height of its middle. The stele is about 1.7 m wide and 2.5 m tall. */
export const ALTAR_GLOW = { width: 1.8, height: 2.4, y: 1.25 } as const;

/** Where the altar glow stands: the keypad's ground point (x, z). The plate sits on the wall face behind it. */
export interface AltarGlowPlacement {
  readonly x: number;
  readonly z: number;
}

/** How far behind the keypad anchor the altar's wall face stands, in meters (`ALTAR_WALL_Z` is the anchor minus 0.5). */
export const ALTAR_WALL_BEHIND = 0.5;

interface Opening {
  readonly id: CryptOpening;
  /** The slab group that sinks, or null for the altar. */
  readonly slab: Object3D | null;
  /** How far the slab sinks in total, in meters. */
  readonly sink: number;
  readonly glow: Mesh;
  /** 0 closed, 1 open. */
  target: number;
  progress: number;
}

/** How much of the glow a doorway keeps at its rim: the warm light spills out to the frame. */
const DOORWAY_RIM = 0.6;

/** Which opening a soft glow is for: the altar stele fades out, a doorway stays lit out to its frame. */
export type SoftGlowKind = 'altar' | 'doorway';
/** Side of the soft glow texture in texels (one small data texture, made once with the Crypt). */
const SOFT_GLOW_TEXELS = 64;

/** Opacity at the middle of the altar glow; it falls to 0 at the rim of the plate. */
const SOFT_GLOW_PEAK = 0.85;

function hexByte(hex: string, at: number): number {
  return Number.parseInt(hex.slice(at, at + 2), 16);
}

/**
 * A soft glow: candle colored light that fades through pumpkin toward the rim, so it reads as light and not as
 * a hard edged sheet. Unlit, built from a generated `DataTexture` (no canvas, so it also builds under Vitest).
 * Palette colors only.
 * - `altar`: transparent, fading to nothing at the rim, so the stele and wall show through.
 * - `doorway`: opaque, fading into night-navy at the rim. It stays opaque so it writes the depth and normals
 *   the ink outline reads (a transparent plate let the outline draw the wall courses behind the doorway).
 */
export function createSoftGlowMaterial(kind: SoftGlowKind = 'altar'): MeshBasicMaterial {
  const size = SOFT_GLOW_TEXELS;
  const data = new Uint8Array(size * size * 4);
  const rim = kind === 'altar' ? 0 : DOORWAY_RIM;
  const candle = PALETTE.candle;
  const pumpkin = PALETTE.pumpkin;
  const navy = PALETTE['night-navy'];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const d = Math.min(1, Math.sqrt(u * u + v * v));
      // 1 in the middle, 0 at the rim, with a smooth shoulder.
      const t = 1 - d;
      const fall = t * t * (3 - 2 * t);
      // Candle in the middle, pumpkin toward the rim.
      const mix = Math.min(1, d * 1.2);
      const at = (y * size + x) * 4;
      // A doorway is full candle light in the middle; the altar keeps some of the wall showing through.
      const strength = (kind === 'altar' ? SOFT_GLOW_PEAK : 1) * (rim + (1 - rim) * fall);
      for (let c = 0; c < 3; c += 1) {
        const light = hexByte(candle, 1 + c * 2) * (1 - mix) + hexByte(pumpkin, 1 + c * 2) * mix;
        // The doorway bakes the fade into the color, over night-navy.
        data[at + c] = Math.round(kind === 'altar' ? light : hexByte(navy, 1 + c * 2) * (1 - strength) + light * strength);
      }
      data[at + 3] = kind === 'altar' ? Math.round(255 * strength) : 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.name = 'crypt-glow';
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  const transparent = kind === 'altar';
  return new MeshBasicMaterial({ name: 'crypt-glow', map: texture, transparent, depthWrite: !transparent, fog: false });
}

export class CryptDoors {
  private readonly openings: Opening[] = [];
  private readonly geometries: PlaneGeometry[] = [];
  private readonly materials: MeshBasicMaterial[] = [];

  /**
   * @param doors The built door slabs by id (`ZoneWorlds`). A placement without a door is skipped.
   * @param placements The door placements the slabs were built from (the glow needs their size).
   * @param altar Where the numeric altar stands, or null for a Crypt without one.
   * @param parent The level root the altar glow joins (the door glows join their own door root).
   */
  constructor(
    doors: Readonly<Partial<Record<DoorId, BuiltDoor>>>,
    placements: readonly DoorPlacement[],
    altar: AltarGlowPlacement | null,
    parent: Object3D,
  ) {
    // One soft glow for all the doorways (warm out to the frame), one for the altar stele (fades out).
    const material = createSoftGlowMaterial('doorway');
    this.materials.push(material);
    for (const placement of placements) {
      const door = doors[placement.id];
      if (door === undefined) continue;
      const glow = this.makeGlow(material, placement.width, placement.height);
      // In the door's own frame: the front looks along +Z, the floor is at y 0 and the wall face at z 0.
      glow.position.set(0, placement.height / 2, GLOW_OFFSET);
      door.root.add(glow);
      this.openings.push({
        id: placement.id,
        slab: door.slab,
        sink: placement.height + SINK_MARGIN,
        glow,
        target: 0,
        progress: 0,
      });
    }
    if (altar !== null) {
      // The stele has no doorway to fill, so its glow is a soft light, not a sheet (zone3-crypt.jpg).
      const altarMaterial = createSoftGlowMaterial();
      this.materials.push(altarMaterial);
      const glow = this.makeGlow(altarMaterial, ALTAR_GLOW.width, ALTAR_GLOW.height);
      glow.position.set(altar.x, ALTAR_GLOW.y, altar.z - ALTAR_WALL_BEHIND + GLOW_OFFSET);
      parent.add(glow);
      this.openings.push({ id: 'numericAltar', slab: null, sink: 0, glow, target: 0, progress: 0 });
    }
  }

  /** The openings this Crypt has, in the order they were built. */
  get ids(): readonly CryptOpening[] {
    return this.openings.map((o) => o.id);
  }

  /** True once `open(id)` was called and no `closeAll` followed (the animation may still run). */
  isOpen(id: CryptOpening): boolean {
    const opening = this.find(id);
    return opening !== null && opening.target === 1;
  }

  /** How far the opening has moved: 0 closed, 1 fully open. 0 for an opening this Crypt does not have. */
  progressOf(id: CryptOpening): number {
    return this.find(id)?.progress ?? 0;
  }

  /** Starts opening one door, the altar or the exit. Opening one that is open, or that does not exist, changes nothing. */
  open(id: CryptOpening): void {
    const opening = this.find(id);
    if (opening !== null) opening.target = 1;
  }

  /** Shuts everything at once (a new run): slabs back in the doorways, glows hidden. */
  closeAll(): void {
    for (let i = 0; i < this.openings.length; i += 1) {
      const opening = this.openings[i]!;
      opening.target = 0;
      opening.progress = 0;
      this.apply(opening);
    }
  }

  /** Moves every opening that is not at its target. Simulation seconds. Allocation free. */
  update(simDt: number): void {
    if (!(simDt > 0)) return;
    const step = simDt / DOOR_OPEN_SECONDS;
    for (let i = 0; i < this.openings.length; i += 1) {
      const opening = this.openings[i]!;
      if (opening.progress === opening.target) continue;
      opening.progress =
        opening.target > opening.progress
          ? Math.min(opening.target, opening.progress + step)
          : Math.max(opening.target, opening.progress - step);
      this.apply(opening);
    }
  }

  dispose(): void {
    // The plates' geometry, glow materials and their data textures are ours.
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) {
      material.map?.dispose();
      material.dispose();
    }
  }

  private find(id: CryptOpening): Opening | null {
    for (let i = 0; i < this.openings.length; i += 1) {
      if (this.openings[i]!.id === id) return this.openings[i]!;
    }
    return null;
  }

  /** The slab sinks and the glow shows from the first moment of the opening. */
  private apply(opening: Opening): void {
    // A closed slab sits at exactly 0 (not -0), back in its doorway.
    if (opening.slab !== null) opening.slab.position.y = opening.progress === 0 ? 0 : -opening.progress * opening.sink;
    opening.glow.visible = opening.progress > 0;
  }

  private makeGlow(material: Material, width: number, height: number): Mesh {
    const geometry = new PlaneGeometry(width, height);
    this.geometries.push(geometry);
    const glow = new Mesh(geometry, material);
    glow.name = 'crypt-opening-glow';
    glow.visible = false;
    glow.castShadow = false;
    glow.receiveShadow = false;
    return glow;
  }
}
