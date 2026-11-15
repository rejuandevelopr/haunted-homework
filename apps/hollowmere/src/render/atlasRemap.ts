import { Color, Vector3, Vector4 } from 'three';
import { paletteColor, type PaletteToken } from './palette';

/**
 * Atlas remap (art-style.md: palette tokens only, no purple, pink, brown-red or
 * green surfaces). The KayKit and Kenney atlases paint walls brown, roofs and
 * fences green, stone lavender. The toon material keeps the atlas as its color
 * map, and the shader then snaps every texel to the nearest *source* color of the
 * kit's remap table and outputs that entry's palette token instead.
 *
 * Tables are per surface role, because the same atlas color means different
 * things on different kits (light brown is plaster on a wall, a beam on an
 * overhang). Sources are the atlas colors the kits actually sample (measured from
 * the optimized models). An entry can also glow: jack o' lantern faces, lantern
 * glass. Glow is added after lighting and shadows, so bloom picks it up.
 *
 * `remapAtlasColor` is the CPU copy of the shader lookup, for tests. Keep the two in sync.
 */

export interface AtlasRemapEntry {
  /** Atlas color (sRGB hex) as the kit samples it. */
  readonly from: string;
  /** Palette token the surface becomes. */
  readonly to: PaletteToken;
  /** Emissive strength in the `to` color (0 = no glow). Above about 1.5 the surface blooms. */
  readonly glow?: number;
}

/** Glow of lantern flames and glass: bright enough to bloom from across the street. */
export const LANTERN_GLOW = 3;
/** Glow of carved jack o' lantern faces. */
export const JACK_GLOW = 2.4;
/** Glow of a jack o' lantern's skin: warm from the candle inside, well under the bloom threshold. */
export const JACK_SKIN_GLOW = 0.3;

export const ATLAS_REMAPS = {
  /** Kenney Fantasy Town wall modules: planks and plaster become stone, beams dark wood. */
  'timber-wall': [
    { from: '#cc8665', to: 'stone-blue' },
    { from: '#be7d5c', to: 'stone-blue' },
    { from: '#c88465', to: 'stone-blue' },
    { from: '#c17d5e', to: 'stone-blue' },
    { from: '#9d5e4a', to: 'night-navy' },
    { from: '#86503e', to: 'night-navy' },
    { from: '#985b47', to: 'night-navy' },
    { from: '#8a5442', to: 'night-navy' },
    { from: '#aeb6da', to: 'mist' },
    { from: '#a0a9ca', to: 'stone-blue' },
    { from: '#8d94b1', to: 'stone-blue' },
    { from: '#777d94', to: 'night-navy' },
    { from: '#656a81', to: 'night-navy' },
  ],
  /**
   * Kenney Fantasy Town plaster modules as half timbered walls (docs/concept/street.jpg):
   * the brown frame, braces, rails, shutters and window bars become dark timber
   * (night-navy), the lavender plaster and window reveals stone-blue. Walls stay cool;
   * warm color only comes from lanterns and candles.
   */
  'half-timber': [
    { from: '#cc8665', to: 'night-navy' },
    { from: '#be7d5c', to: 'night-navy' },
    { from: '#c07c5c', to: 'night-navy' },
    { from: '#c17d5e', to: 'night-navy' },
    { from: '#ba785a', to: 'night-navy' },
    { from: '#cb8564', to: 'night-navy' },
    { from: '#d28b68', to: 'night-navy' },
    { from: '#aeb6da', to: 'stone-blue' },
    { from: '#8d94b1', to: 'stone-blue' },
    { from: '#a6aed0', to: 'stone-blue' },
    { from: '#9499b7', to: 'stone-blue' },
    { from: '#a9b0d4', to: 'stone-blue' },
  ],
  /** Door leaves: dark planks, darker frame. */
  door: [
    { from: '#d18966', to: 'night-navy' },
    { from: '#c78363', to: 'night-navy' },
    { from: '#a5654b', to: 'ink-night' },
    { from: '#794a3a', to: 'ink-night' },
  ],
  /** Beams under jutting stories: all dark wood. */
  timber: [
    { from: '#d28b68', to: 'night-navy' },
    { from: '#ba785a', to: 'night-navy' },
    { from: '#a6634c', to: 'ink-night' },
  ],
  /** Roofs: teal tiles become slate, the ridge mist, the brown trim dark wood. */
  roof: [
    { from: '#46a186', to: 'stone-blue' },
    { from: '#4aa78e', to: 'stone-blue' },
    { from: '#5ebfaa', to: 'mist' },
    { from: '#ba785a', to: 'night-navy' },
    { from: '#7c839c', to: 'stone-blue' },
    { from: '#b5bde3', to: 'mist' },
  ],
  /** Cobblestones and gravestones (Kenney lavender greys, KayKit blue greys). */
  stone: [
    { from: '#a2a8ca', to: 'stone-blue' },
    { from: '#bac6ed', to: 'mist' },
    { from: '#aeb6da', to: 'mist' },
    { from: '#8e95b0', to: 'stone-blue' },
    { from: '#7c839c', to: 'stone-blue' },
    { from: '#575c71', to: 'night-navy' },
    { from: '#9facb1', to: 'mist' },
    { from: '#6c7478', to: 'stone-blue' },
    { from: '#5a6064', to: 'stone-blue' },
  ],
  /** Iron fences: green bars go ink dark, grey rails dark navy, the stone border stays stone. */
  iron: [
    { from: '#3ea77a', to: 'ink-night' },
    { from: '#5ac389', to: 'ink-night' },
    { from: '#20896b', to: 'ink-night' },
    { from: '#bac6ed', to: 'stone-blue' },
    { from: '#aeb6da', to: 'stone-blue' },
    { from: '#999dbc', to: 'night-navy' },
    { from: '#8e95b0', to: 'night-navy' },
    { from: '#7c839c', to: 'night-navy' },
  ],
  /** Coffins: lit planks stone, the rest dark wood. */
  wood: [
    { from: '#eb9066', to: 'stone-blue' },
    { from: '#dd865f', to: 'stone-blue' },
    { from: '#cc7653', to: 'night-navy' },
    { from: '#b76646', to: 'night-navy' },
    { from: '#905641', to: 'ink-night' },
  ],
  /** KayKit pumpkins: orange skin, dark stem, glowing carved face. */
  pumpkin: [
    { from: '#e87835', to: 'pumpkin' },
    { from: '#cf6b34', to: 'pumpkin' },
    { from: '#a34d2a', to: 'pumpkin' },
    { from: '#8d3c25', to: 'pumpkin' },
    { from: '#74645a', to: 'night-navy' },
    { from: '#564a43', to: 'night-navy' },
    { from: '#333333', to: 'candle', glow: JACK_GLOW },
  ],
  /**
   * KayKit jack o' lanterns: like `pumpkin`, but the candle inside also warms the
   * skin a little (`JACK_SKIN_GLOW`), so a jack o' lantern reads lit from within
   * even in a house's moon shadow (docs/concept/street.jpg doorsteps).
   */
  jack: [
    { from: '#e87835', to: 'pumpkin', glow: JACK_SKIN_GLOW },
    { from: '#cf6b34', to: 'pumpkin', glow: JACK_SKIN_GLOW },
    { from: '#a34d2a', to: 'pumpkin', glow: JACK_SKIN_GLOW },
    { from: '#8d3c25', to: 'pumpkin', glow: JACK_SKIN_GLOW },
    { from: '#74645a', to: 'night-navy' },
    { from: '#564a43', to: 'night-navy' },
    { from: '#333333', to: 'candle', glow: JACK_GLOW },
  ],
  /** KayKit lanterns and lamp posts: iron dark, wooden post dark, glass and flame glowing. */
  lantern: [
    { from: '#919ea3', to: 'stone-blue' },
    { from: '#6d7579', to: 'night-navy' },
    { from: '#5f676b', to: 'night-navy' },
    { from: '#4a5055', to: 'ink-night' },
    { from: '#3c4247', to: 'ink-night' },
    { from: '#7d6c60', to: 'night-navy' },
    { from: '#5c5049', to: 'night-navy' },
    { from: '#fcc75e', to: 'candle', glow: LANTERN_GLOW },
    { from: '#fed063', to: 'candle', glow: LANTERN_GLOW },
    { from: '#f37f37', to: 'pumpkin', glow: LANTERN_GLOW },
    { from: '#f59642', to: 'pumpkin', glow: LANTERN_GLOW },
  ],
  /** KayKit candles: pale wax (mist, bone is for characters), dark holder. */
  candle: [
    { from: '#f3f5f7', to: 'mist' },
    { from: '#adbac1', to: 'stone-blue' },
    { from: '#60544a', to: 'night-navy' },
  ],
  /**
   * KayKit Skeleton Minion (a character, so bone and blood-candy are allowed): the
   * painted tan bone gradient becomes flat bone (the toon ramp does the shading),
   * the brown-red cloak blood-candy, so the skeleton reads against the blue night.
   * Eye sockets and dark gaps go ink dark, leather straps dark navy, iron stone.
   */
  skeleton: [
    { from: '#f2e7db', to: 'bone' },
    { from: '#e3bf9e', to: 'bone' },
    { from: '#d6a97b', to: 'bone' },
    { from: '#c79765', to: 'bone' },
    { from: '#bb8c61', to: 'bone' },
    { from: '#9e7354', to: 'stone-blue' },
    { from: '#73523f', to: 'ink-night' },
    { from: '#482f2f', to: 'ink-night' },
    { from: '#bf7b59', to: 'blood-candy' },
    { from: '#a9674e', to: 'blood-candy' },
    { from: '#844632', to: 'blood-candy' },
    { from: '#6e6055', to: 'night-navy' },
    { from: '#544742', to: 'night-navy' },
    { from: '#9fa6a8', to: 'mist' },
    { from: '#7e8283', to: 'stone-blue' },
    { from: '#151b1e', to: 'ink-night' },
  ],
} as const satisfies Record<string, readonly AtlasRemapEntry[]>;

export type AtlasRemapKey = keyof typeof ATLAS_REMAPS;

/** Tables for characters. They may also use the character tokens (art-style.md: bone and blood-candy). */
export const CHARACTER_REMAP_KEYS: readonly AtlasRemapKey[] = ['skeleton'];

/** Largest table the shader holds. */
export const ATLAS_REMAP_MAX = 16;

/** Palette tokens an environment surface may become (art-style.md: bone and blood-candy are for characters and UI, slime for ghosts). */
export const ENVIRONMENT_TOKENS: readonly PaletteToken[] = [
  'ink-night',
  'night-navy',
  'dusk-teal',
  'stone-blue',
  'mist',
  'pumpkin',
  'candle',
  'ink',
];

/** Palette tokens a character surface may become: the environment tokens plus bone and blood-candy. */
export const CHARACTER_TOKENS: readonly PaletteToken[] = [...ENVIRONMENT_TOKENS, 'bone', 'blood-candy'];

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexRgb(hex: number): Rgb {
  return { r: ((hex >> 16) & 0xff) / 255, g: ((hex >> 8) & 0xff) / 255, b: (hex & 0xff) / 255 };
}

function parseHex(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}

/**
 * The remap entry the shader picks for an atlas color: the nearest source by
 * squared distance in sRGB. Ties go to the earlier entry.
 */
export function remapAtlasColor(key: AtlasRemapKey, color: string | number): AtlasRemapEntry {
  const table: readonly AtlasRemapEntry[] = ATLAS_REMAPS[key];
  const c = hexRgb(typeof color === 'number' ? color : parseHex(color));
  let best = table[0]!;
  let bestDistance = Infinity;
  for (const entry of table) {
    const s = hexRgb(parseHex(entry.from));
    const d = (c.r - s.r) ** 2 + (c.g - s.g) ** 2 + (c.b - s.b) ** 2;
    if (d < bestDistance) {
      best = entry;
      bestDistance = d;
    }
  }
  return best;
}

/** Shader uniforms for one remap table. */
export interface AtlasRemapUniforms {
  /** Source colors in sRGB 0..1 (the shader encodes the texel to sRGB before comparing). */
  hlkRemapFrom: { value: Vector3[] };
  /** Target colors in the linear working space; `w` is the glow. */
  hlkRemapTo: { value: Vector4[] };
  hlkRemapCount: { value: number };
}

const uniformCache = new Map<AtlasRemapKey, AtlasRemapUniforms>();

/** The uniforms for a table, built once and shared by every material using it. */
export function atlasRemapUniforms(key: AtlasRemapKey): AtlasRemapUniforms {
  const cached = uniformCache.get(key);
  if (cached) return cached;
  const table: readonly AtlasRemapEntry[] = ATLAS_REMAPS[key];
  if (table.length > ATLAS_REMAP_MAX) throw new Error(`Atlas remap "${key}" has more than ${ATLAS_REMAP_MAX} entries.`);
  const from: Vector3[] = [];
  const to: Vector4[] = [];
  for (let i = 0; i < ATLAS_REMAP_MAX; i += 1) {
    const entry = table[Math.min(i, table.length - 1)]!;
    const s = hexRgb(parseHex(entry.from));
    from.push(new Vector3(s.r, s.g, s.b));
    const target: Color = paletteColor(entry.to);
    to.push(new Vector4(target.r, target.g, target.b, entry.glow ?? 0));
  }
  const uniforms: AtlasRemapUniforms = {
    hlkRemapFrom: { value: from },
    hlkRemapTo: { value: to },
    hlkRemapCount: { value: table.length },
  };
  uniformCache.set(key, uniforms);
  return uniforms;
}

/** GLSL: declarations (before main). */
export const ATLAS_REMAP_PARS_GLSL = /* glsl */ `
#ifdef HLK_ATLAS_REMAP
uniform vec3 hlkRemapFrom[ ${ATLAS_REMAP_MAX} ];
uniform vec4 hlkRemapTo[ ${ATLAS_REMAP_MAX} ];
uniform int hlkRemapCount;
vec4 hlkRemapAtlas( const in vec3 linearColor ) {
  vec3 c = sRGBTransferOETF( vec4( linearColor, 1.0 ) ).rgb;
  vec4 best = hlkRemapTo[ 0 ];
  float bestDistance = 1e9;
  for ( int i = 0; i < ${ATLAS_REMAP_MAX}; i ++ ) {
    if ( i >= hlkRemapCount ) break;
    vec3 d = c - hlkRemapFrom[ i ];
    float distance = dot( d, d );
    if ( distance < bestDistance ) {
      bestDistance = distance;
      best = hlkRemapTo[ i ];
    }
  }
  return best;
}
#endif
`;

/** GLSL: runs right after `map_fragment`. Writes the palette color and the glow. */
export const ATLAS_REMAP_GLSL = /* glsl */ `
#ifdef HLK_ATLAS_REMAP
vec4 hlkRemapped = hlkRemapAtlas( diffuseColor.rgb );
diffuseColor.rgb = hlkRemapped.rgb;
hlkGlow = hlkRemapped.rgb * hlkRemapped.a;
#endif
`;
