/**
 * Kit registry: maps kit keys used in layouts (and later in AI generated
 * level JSON) to compressed .glb files.
 *
 * Paths are relative to the /assets folder, which Vite serves at the site
 * root (see `publicDir` in vite.config.ts). Files are produced by
 * `npm run assets:optimize`, which mirrors the pack folder layout under
 * `assets/models`.
 *
 * Every model added here must have a matching entry in ASSETS.md.
 */

export type KitCategory = 'building' | 'prop' | 'light' | 'character';

export interface KitEntry {
  readonly path: string;
  readonly category: KitCategory;
}

export const KIT_REGISTRY = {
  // KayKit City Builder Bits
  building_a: { path: 'models/kaykit-city/building_A.glb', category: 'building' },
  building_b: { path: 'models/kaykit-city/building_B.glb', category: 'building' },
  building_c: { path: 'models/kaykit-city/building_C.glb', category: 'building' },
  building_d: { path: 'models/kaykit-city/building_D.glb', category: 'building' },

  // KayKit Halloween Bits
  pumpkin: { path: 'models/kaykit-halloween/pumpkin_orange.glb', category: 'prop' },
  pumpkin_jack: { path: 'models/kaykit-halloween/pumpkin_orange_jackolantern.glb', category: 'prop' },
  candle_cluster: { path: 'models/kaykit-halloween/candle_triple.glb', category: 'light' },
  lantern: { path: 'models/kaykit-halloween/lantern_standing.glb', category: 'light' },

  // Kenney Graveyard Kit
  grave_cross: { path: 'models/kenney-graveyard/gravestone-cross.glb', category: 'prop' },
  grave_round: { path: 'models/kenney-graveyard/gravestone-round.glb', category: 'prop' },
  fence: { path: 'models/kenney-graveyard/iron-fence.glb', category: 'prop' },
  coffin: { path: 'models/kenney-graveyard/coffin.glb', category: 'prop' },

  // KayKit Skeletons
  skeleton: { path: 'models/kaykit-skeletons/Skeleton_Minion.glb', category: 'character' },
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
