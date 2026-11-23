/**
 * Kit registry: maps kit keys used in layouts (and later in AI generated
 * level JSON) to compressed .glb files.
 *
 * Paths are relative to the /assets folder, which Vite serves at the site
 * root (see `publicDir` in vite.config.ts). Files are produced by
 * `npm run assets:optimize`, which mirrors the pack folder layout under
 * `assets/models`.
 *
 * Scope: only what Hollowmere Lane needs (buildings, cobblestone, lanterns,
 * pumpkins, graves, fences, crypt stonework, skeletons). The game loads a model only when a
 * level layout references its key, never a whole folder. Keep the sum of all
 * entries well under the 15 MB first load budget.
 *
 * Every model added here must have a matching entry in ASSETS.md.
 */

import type { AtlasRemapKey } from '../render/atlasRemap';

export type KitCategory = 'building' | 'ground' | 'prop' | 'light' | 'character' | 'animation';

export interface KitEntry {
  readonly path: string;
  readonly category: KitCategory;
  /** Atlas remap table that turns the pack's atlas colors into palette tokens (render/atlasRemap.ts). */
  readonly remap?: AtlasRemapKey;
  /** Per mesh name overrides of `remap`, for parts that share atlas colors with the rest of the kit. */
  readonly meshRemap?: Readonly<Record<string, AtlasRemapKey>>;
  /** Ground kit lit by the flat lantern pools instead of the point lights (render/lightPools.ts). */
  readonly lightPools?: boolean;
}

export const KIT_REGISTRY = {
  // Kenney Fantasy Town Kit: modular half timbered buildings
  wall_wood: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood.glb', category: 'building', remap: 'timber-wall' },
  wall_wood_door: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood-door.glb',
    category: 'building',
    remap: 'timber-wall',
    meshRemap: { door: 'door' },
  },
  wall_wood_shutters: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood-window-shutters.glb',
    category: 'building',
    remap: 'timber-wall',
  },
  wall_wood_window: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood-window-small.glb',
    category: 'building',
    remap: 'timber-wall',
  },
  wall_stone: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall.glb', category: 'building', remap: 'timber-wall' },
  overhang: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/overhang.glb', category: 'building', remap: 'timber' },
  roof_gable: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/roof-gable.glb', category: 'building', remap: 'roof' },
  roof_high_gable: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/roof-high-gable.glb',
    category: 'building',
    remap: 'roof',
  },
  chimney: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/chimney.glb', category: 'building', remap: 'timber-wall' },
  // Half timbered house facades (plaster modules, remapped to dark beams on stone-blue plaster)
  wall_timber_cross: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-detail-cross.glb',
    category: 'building',
    remap: 'half-timber',
  },
  wall_timber_diagonal: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-detail-diagonal.glb',
    category: 'building',
    remap: 'half-timber',
  },
  wall_timber_rail: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-detail-horizontal.glb',
    category: 'building',
    remap: 'half-timber',
  },
  wall_timber_door: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-doorway-square.glb',
    category: 'building',
    remap: 'half-timber',
  },
  wall_timber_window: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-window-glass.glb',
    category: 'building',
    remap: 'half-timber',
  },
  wall_timber_shutters: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-window-shutters.glb',
    category: 'building',
    remap: 'half-timber',
  },
  stairs_wood: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/stairs-wood.glb', category: 'building', remap: 'timber' },

  // Kenney Fantasy Town Kit: cobblestone street
  // (the cobblestones and curb stones themselves are built in code: level/cobbles.ts)
  cobble_road: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/road.glb',
    category: 'ground',
    remap: 'stone',
    lightPools: true,
  },
  cobble_curb: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/road-curb.glb',
    category: 'ground',
    remap: 'stone',
    lightPools: true,
  },

  // Lanterns and candles
  lantern_wall: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/lantern.glb', category: 'light', remap: 'lantern' },
  lantern: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/lantern_standing.glb', category: 'light', remap: 'lantern' },
  // KayKit hanging lantern on an iron wall bracket: the bracket is built in code from
  // every entry of this kit and reaches back along the entry's model -X to the wall
  // (level/wallLanterns.ts).
  lantern_bracket: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/lantern_hanging.glb', category: 'light', remap: 'lantern' },
  lamp_post: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/post_lantern.glb', category: 'light', remap: 'lantern' },
  candle_cluster: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/candle_triple.glb', category: 'light', remap: 'candle' },

  // KayKit Halloween Bits: pumpkins
  pumpkin: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/pumpkin_orange.glb', category: 'prop', remap: 'pumpkin' },
  pumpkin_jack: {
    path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/pumpkin_orange_jackolantern.glb',
    category: 'prop',
    remap: 'jack',
  },
  pumpkin_small: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/pumpkin_orange_small.glb', category: 'prop', remap: 'pumpkin' },

  // Graves and coffins
  grave_cross: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/gravestone-cross.glb', category: 'prop', remap: 'stone' },
  grave_round: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/gravestone-round.glb', category: 'prop', remap: 'stone' },
  grave_mound: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/grave_A.glb', category: 'prop', remap: 'stone' },
  coffin: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/coffin.glb', category: 'prop', remap: 'wood' },
  // Graveyard Gate (Zone 1) gravestones: a broken slab, a wide slab and a bevelled slab
  grave_broken: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/gravestone-broken.glb', category: 'prop', remap: 'stone' },
  grave_wide: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/gravestone-wide.glb', category: 'prop', remap: 'stone' },
  grave_bevel: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/gravestone-bevel.glb', category: 'prop', remap: 'stone' },

  // Fences
  fence: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/iron-fence.glb', category: 'prop', remap: 'iron' },
  fence_gate: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/iron-fence-border-gate.glb', category: 'prop', remap: 'iron' },
  fence_broken: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/iron-fence-damaged.glb', category: 'prop', remap: 'iron' },
  // Stone gate pillar with an iron finial: stands at each side of the Graveyard Gate
  fence_column: {
    path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/iron-fence-border-column.glb',
    category: 'prop',
    remap: 'iron',
  },

  // Bare trees of the Graveyard Gate: tapering stacks of this trunk section (dark wood remap)
  tree_trunk_long: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/trunk-long.glb', category: 'prop', remap: 'wood' },

  // The Crypt (Zone 3): vaulted stone hall. Walls and pillars are scaled up in the layout
  // (one wall piece is 1 m wide and 0.725 m high at scale 1). The `stone` remap turns every
  // lavender grey, and the few orange trim texels of the large pillar, into stone tokens.
  crypt_wall: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/stone-wall.glb', category: 'building', remap: 'stone' },
  crypt_wall_column: {
    path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/stone-wall-column.glb',
    category: 'building',
    remap: 'stone',
  },
  crypt_wall_damaged: {
    path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/stone-wall-damaged.glb',
    category: 'building',
    remap: 'stone',
  },
  crypt_pillar: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/pillar-square.glb', category: 'building', remap: 'stone' },
  crypt_pillar_large: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/pillar-large.glb', category: 'building', remap: 'stone' },
  // Stone altar slab
  crypt_altar: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/altar-stone.glb', category: 'prop', remap: 'stone' },

  // The Bell Tower (Zone 4): moonlit stone arches from the Kenney Fantasy Town Kit building modules, a stone
  // pillar and stone stairs. The `stone` remap turns the lavender greys and the few brown texels into stone tokens.
  // One arch module is a half arch (its curve starts at the module's -Z edge); two, one turned by 180 degrees, make an arch.
  tower_arch_top: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-arch-top.glb', category: 'building', remap: 'stone' },
  tower_pillar: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/pillar-stone.glb', category: 'building', remap: 'stone' },
  tower_stairs: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/stairs-stone.glb', category: 'building', remap: 'stone' },

  // KayKit Skeletons: enemies plus the shared Rig_Medium animation clips
  skeleton: {
    path: 'models/KayKit_Skeletons_1.1_FREE/characters/gltf/Skeleton_Minion.glb',
    category: 'character',
    remap: 'skeleton',
  },
  skeleton_warrior: {
    path: 'models/KayKit_Skeletons_1.1_FREE/characters/gltf/Skeleton_Warrior.glb',
    category: 'character',
    // Same atlas as the minion: bone, blood-candy cloak, stone-blue armor (the Pumpkin Warden's body).
    remap: 'skeleton',
  },
  anim_movement: {
    path: 'models/KayKit_Skeletons_1.1_FREE/Animations/gltf/Rig_Medium/Rig_Medium_MovementBasic.glb',
    category: 'animation',
  },
  anim_general: {
    path: 'models/KayKit_Skeletons_1.1_FREE/Animations/gltf/Rig_Medium/Rig_Medium_General.glb',
    category: 'animation',
  },
} as const satisfies Record<string, KitEntry>;

export type KitKey = keyof typeof KIT_REGISTRY;

/** Type guard. Uses an own-property check so keys like "toString" are rejected. */
export function isKitKey(key: string): key is KitKey {
  return Object.prototype.hasOwnProperty.call(KIT_REGISTRY, key);
}

/** Returns the registry entry for a key, or throws for unknown keys. */
export function getKitEntry(key: string): KitEntry {
  if (!isKitKey(key)) {
    throw new Error(`Unknown kit key: "${key}"`);
  }
  return KIT_REGISTRY[key];
}

/** Returns the model path (relative to /assets) for a key, or throws for unknown keys. */
export function getKitPath(key: string): string {
  return getKitEntry(key).path;
}

export function listKitKeys(): KitKey[] {
  return Object.keys(KIT_REGISTRY) as KitKey[];
}
