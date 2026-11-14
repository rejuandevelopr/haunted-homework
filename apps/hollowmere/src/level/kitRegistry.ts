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
 * pumpkins, graves, fences, skeletons). The game loads a model only when a
 * level layout references its key, never a whole folder. Keep the sum of all
 * entries well under the 15 MB first load budget.
 *
 * Every model added here must have a matching entry in ASSETS.md.
 */

export type KitCategory = 'building' | 'ground' | 'prop' | 'light' | 'character' | 'animation';

export interface KitEntry {
  readonly path: string;
  readonly category: KitCategory;
}

export const KIT_REGISTRY = {
  // Kenney Fantasy Town Kit: modular half timbered buildings
  wall_wood: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood.glb', category: 'building' },
  wall_wood_door: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood-door.glb', category: 'building' },
  wall_wood_shutters: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood-window-shutters.glb',
    category: 'building',
  },
  wall_wood_window: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall-wood-window-small.glb',
    category: 'building',
  },
  wall_stone: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/wall.glb', category: 'building' },
  overhang: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/overhang.glb', category: 'building' },
  roof_gable: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/roof-gable.glb', category: 'building' },
  roof_high_gable: {
    path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/roof-high-gable.glb',
    category: 'building',
  },
  chimney: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/chimney.glb', category: 'building' },
  stairs_wood: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/stairs-wood.glb', category: 'building' },

  // Kenney Fantasy Town Kit: cobblestone street
  cobble_road: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/road.glb', category: 'ground' },
  cobble_curb: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/road-curb.glb', category: 'ground' },

  // Lanterns and candles
  lantern_wall: { path: 'models/kenney_fantasy-town-kit_2.0/Models/GLB format/lantern.glb', category: 'light' },
  lantern: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/lantern_standing.glb', category: 'light' },
  lantern_hanging: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/lantern_hanging.glb', category: 'light' },
  lamp_post: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/post_lantern.glb', category: 'light' },
  candle_cluster: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/candle_triple.glb', category: 'light' },

  // KayKit Halloween Bits: pumpkins
  pumpkin: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/pumpkin_orange.glb', category: 'prop' },
  pumpkin_jack: {
    path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/pumpkin_orange_jackolantern.glb',
    category: 'prop',
  },
  pumpkin_small: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/pumpkin_orange_small.glb', category: 'prop' },

  // Graves and coffins
  grave_cross: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/gravestone-cross.glb', category: 'prop' },
  grave_round: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/gravestone-round.glb', category: 'prop' },
  grave_mound: { path: 'models/KayKit_HalloweenBits_1.0_FREE/Assets/gltf/grave_A.glb', category: 'prop' },
  coffin: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/coffin.glb', category: 'prop' },

  // Fences
  fence: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/iron-fence.glb', category: 'prop' },
  fence_gate: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/iron-fence-border-gate.glb', category: 'prop' },
  fence_broken: { path: 'models/kenney_graveyard-kit_5.0/Models/GLB format/iron-fence-damaged.glb', category: 'prop' },

  // KayKit Skeletons: enemies plus the shared Rig_Medium animation clips
  skeleton: { path: 'models/KayKit_Skeletons_1.1_FREE/characters/gltf/Skeleton_Minion.glb', category: 'character' },
  skeleton_warrior: {
    path: 'models/KayKit_Skeletons_1.1_FREE/characters/gltf/Skeleton_Warrior.glb',
    category: 'character',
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
