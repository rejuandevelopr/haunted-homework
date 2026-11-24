import {
  Color,
  DataTexture,
  FrontSide,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  ShaderChunk,
  type Material,
  type Mesh,
  type Object3D,
  type Side,
  type Texture,
  Vector2,
} from 'three';
import {
  ATLAS_REMAP_GLSL,
  ATLAS_REMAP_PARS_GLSL,
  atlasRemapUniforms,
  type AtlasRemapKey,
  type AtlasRemapUniforms,
} from './atlasRemap';
import { WALL_POOL_LIGHT_GLSL, WALL_POOL_PARS_GLSL, WALL_POOL_UNIFORMS } from './lanternLights';
import { LIGHT_POOL_PARS_GLSL, LIGHT_POOL_UNIFORMS } from './lightPools';
import { nearestToken, paletteColor, type PaletteToken } from './palette';
import { DEFAULT_SKY_SETTINGS, MOON_FOG_GLOW_POWER, skyDirection } from './skySettings';

/**
 * Brightness of the three ramp steps: shadow, mid, light (0 to 255, linear light).
 * Picked so the bands are evenly spaced on screen after sRGB encoding: about 54 %,
 * 77 % and 100 % brightness. The old 90 / 175 / 255 came out at 63 / 85 / 100 %,
 * so mid and light were hard to tell apart. Shadows stay above black so the palette
 * colors still read in the dark.
 */
export const TOON_RAMP_STEPS = [64, 144, 255] as const;

/** The line in three's hemisphere light that blends sky and ground smoothly by the normal. */
export const HEMISPHERE_SMOOTH_WEIGHT = 'float hemiDiffuseWeight = 0.5 * dotNL + 0.5;';
/** Its replacement: sky color on up facing sides, ground color on down facing sides. */
export const HEMISPHERE_HARD_WEIGHT = 'float hemiDiffuseWeight = step( 0.0, dotNL );';

const HARD_HEMISPHERE_LIGHTS_CHUNK = ShaderChunk.lights_pars_begin.replace(
  HEMISPHERE_SMOOTH_WEIGHT,
  HEMISPHERE_HARD_WEIGHT,
);

/** The line in three's lights chunk that darkens a directional light by its shadow map. */
export const DIRECTIONAL_SHADOW_LINE =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
/** Its replacement: keep the light, only record how much of the fragment is in shadow. */
const DIRECTIONAL_SHADOW_CAPTURE =
  'hlkShadow = min( hlkShadow, ' + DIRECTIONAL_SHADOW_LINE.slice('directLight.color *= '.length, -';'.length) + ' );';

/** The line in three's lights chunk that starts the spot lights, right after the point lights. */
export const SPOT_LIGHTS_START_LINE = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )';
/**
 * Point lights run first, so the direct diffuse light at this line is exactly the
 * lantern light. It is kept out of the moon shadow tint: a lantern pool inside a
 * house's moon shadow stays warm and bright.
 */
const POINT_LIGHT_CAPTURE = 'vec3 hlkPointLight = reflectedLight.directDiffuse;\n' + SPOT_LIGHTS_START_LINE;

/** The line in three's point light loop that fills `directLight` for one point light. */
export const POINT_LIGHT_INFO_LINE = 'getPointLightInfo( pointLight, geometryPosition, directLight );';

/**
 * Character rim, per point light: sums the lantern light reaching the sides that face
 * it (`directLight.color` already holds intensity and distance falloff). The view
 * dependent edge mask is applied once, after the lights (CHARACTER_GLSL).
 */
const POINT_LIGHT_RIM_GLSL = /* glsl */ `${POINT_LIGHT_INFO_LINE}
		#ifdef HLK_CHARACTER
		hlkRimSum += directLight.color * smoothstep( 0.0, 0.25, dot( geometryNormal, directLight.direction ) );
		#endif${WALL_POOL_LIGHT_GLSL}`;

const SHADOW_LIGHTS_CHUNK =
  'float hlkShadow = 1.0;\n#ifdef HLK_CHARACTER\nvec3 hlkRimSum = vec3( 0.0 );\n#endif\n' +
  '#if !defined( HLK_LIGHT_POOLS ) && !defined( HLK_CHARACTER )\nfloat hlkWallPool = 0.0;\n#endif\n' +
  ShaderChunk.lights_fragment_begin
    .replace(DIRECTIONAL_SHADOW_LINE, () => DIRECTIONAL_SHADOW_CAPTURE)
    .replace(POINT_LIGHT_INFO_LINE, () => POINT_LIGHT_RIM_GLSL)
    .replace(SPOT_LIGHTS_START_LINE, () => POINT_LIGHT_CAPTURE);

/**
 * Character lantern rule (art-style.md: bone is for skeletons; warm light only from
 * lanterns and candles). On characters (skeletons, later enemies and ghosts) the
 * lantern point lights never tint the albedo: their diffuse light is swapped for a
 * neutral lift (the albedo itself, scaled by the light's brightness and capped at
 * `hlkCharacterLift`), so bone stays bone inside a pool. The warm light shows only
 * as a thin flat rim in `CHARACTER_RIM_TOKEN` on the edges that face a lantern: where
 * the surface turns away from the camera (1 - N·V past `hlkRimEdge`) and a lantern
 * reaches it (summed light past `hlkRimLight.x`, full at `.y`).
 */
export const CHARACTER_RIM_TOKEN: PaletteToken = 'candle';

export const CHARACTER_LIGHT_UNIFORMS = {
  hlkRimColor: { value: paletteColor(CHARACTER_RIM_TOKEN) },
  /** 1 - N·V where the rim starts (60 degrees off the view); full 0.06 later, so it stays a thin hard line. */
  hlkRimEdge: { value: 0.5 },
  /** Lantern light (max channel of intensity times falloff) where the rim starts and where it is full. */
  hlkRimLight: { value: new Vector2(0.4, 1.5) },
  /**
   * Most a lantern can brighten a character, as a fraction of its albedo. A little
   * over the moon's own contribution (0.7 moonlight / pi), so a skeleton in a pool
   * reads as clean bone even on the side turned from the moon, and stays far under
   * the bloom threshold (1).
   */
  hlkCharacterLift: { value: 0.45 },
};

/** Luma weights (Rec. 709) for the neutral lift. */
const CHARACTER_PARS_GLSL = /* glsl */ `
#ifdef HLK_CHARACTER
uniform vec3 hlkRimColor;
uniform float hlkRimEdge;
uniform vec2 hlkRimLight;
uniform float hlkCharacterLift;
float hlkLuma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
#endif`;

/**
 * Toon shadow band (art-style.md): cast shadows are never black. A shadowed
 * fragment keeps its toon lighting and leans `TOON_SHADOW_STRENGTH` of the way
 * toward the `TOON_SHADOW_TINT` token. The soft PCF result is thresholded into a
 * hard edge, so the shadow reads as one flat band and filter noise never shows.
 */
export const TOON_SHADOW_TINT: PaletteToken = 'night-navy';
export const TOON_SHADOW_STRENGTH = 0.6;
/** Shadow map coverage where the band edge starts and ends (about one pixel of smoothing). */
export const TOON_SHADOW_EDGE = [0.4, 0.6] as const;

/** Shared by every toon material, so the tint can be changed in one place at runtime. */
export const TOON_SHADOW_UNIFORMS = {
  hlkShadowTint: { value: paletteColor(TOON_SHADOW_TINT) },
  hlkShadowStrength: { value: TOON_SHADOW_STRENGTH },
};

// Emissive light (glowing glass, carved faces, lit windows) and lantern light are
// taken out before the tint and added back after it, so they stay bright inside
// the moon's shadow. The moon shadow only darkens moon and ambient light.
const SHADOW_BAND_GLSL = /* glsl */ `
float hlkShadowBand = 1.0 - smoothstep( ${TOON_SHADOW_EDGE[0].toFixed(2)}, ${TOON_SHADOW_EDGE[1].toFixed(2)}, hlkShadow );
vec3 hlkUnshadowed = totalEmissiveRadiance + hlkPointLight;
outgoingLight -= hlkUnshadowed;
outgoingLight = mix( outgoingLight, hlkShadowTint, hlkShadowStrength * hlkShadowBand );
#if defined( HLK_LIGHT_POOLS )
// Ground: the flat lantern pools (lightPools.ts) replace the point lights.
outgoingLight += totalEmissiveRadiance + hlkLightPool( diffuseColor.rgb );
#elif defined( HLK_CHARACTER )
// Characters: a neutral lift instead of the warm lantern diffuse, then a thin warm rim
// on the edges that face a lantern (CHARACTER_LIGHT_UNIFORMS).
float hlkLift = min( hlkLuma( hlkPointLight ) / max( hlkLuma( diffuseColor.rgb ), 1e-4 ), hlkCharacterLift );
outgoingLight += totalEmissiveRadiance + diffuseColor.rgb * hlkLift;
float hlkRimLit = max( hlkRimSum.r, max( hlkRimSum.g, hlkRimSum.b ) );
float hlkRimMask = smoothstep( hlkRimEdge, hlkRimEdge + 0.06, 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ) );
outgoingLight = mix( outgoingLight, hlkRimColor, hlkRimMask * smoothstep( hlkRimLight.x, hlkRimLight.y, hlkRimLit ) );
#else
// Walls and props: the lantern light as two hard bands round each lantern (lanternLights.ts
// WALL_POOL_UNIFORMS) instead of its smooth falloff, so facades stay cool blue outside the pool.
outgoingLight += totalEmissiveRadiance + hlkWallPoolColor * diffuseColor.rgb * min( hlkWallPool, hlkWallPoolStrength.x );
#endif
#include <opaque_fragment>`;

const FRAGMENT_PARS_GLSL =
  'uniform vec3 hlkShadowTint;\nuniform float hlkShadowStrength;\n' +
  ATLAS_REMAP_PARS_GLSL +
  '\n' +
  LIGHT_POOL_PARS_GLSL +
  CHARACTER_PARS_GLSL +
  WALL_POOL_PARS_GLSL +
  '\nvoid main() {';

const MAP_REMAP_GLSL = 'vec3 hlkGlow = vec3( 0.0 );\n#include <map_fragment>\n' + ATLAS_REMAP_GLSL;
/**
 * Street lamps (`HLK_LAMP`, entities/StreetLamps.ts): each instance has a `hlkLit` attribute from 0 (unlit) to 1
 * (lit). The glowing atlas texels (lantern glass and flame) glow in proportion to it, and an unlit lamp shows
 * them as cold `LAMP_OFF_TOKEN` glass instead of a warm color, so an unlit street lamp reads dark.
 */
export const LAMP_OFF_TOKEN: PaletteToken = 'night-navy';

/** Shared by every lamp material. */
export const LAMP_UNIFORMS = {
  hlkLampOffColor: { value: paletteColor(LAMP_OFF_TOKEN) },
};

const LAMP_VERTEX_PARS_GLSL = '\n#ifdef HLK_LAMP\nattribute float hlkLit;\nvarying float vHlkLit;\n#endif';
const LAMP_VERTEX_GLSL = '\n#ifdef HLK_LAMP\nvHlkLit = hlkLit;\n#endif';
const LAMP_FRAGMENT_PARS_GLSL = '#ifdef HLK_LAMP\nvarying float vHlkLit;\nuniform vec3 hlkLampOffColor;\n#endif\n';

const EMISSIVE_GLOW_GLSL = /* glsl */ `#include <emissivemap_fragment>
#ifdef HLK_LAMP
{
  float hlkGlass = step( 0.0001, hlkGlow.r + hlkGlow.g + hlkGlow.b );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( hlkLampOffColor, diffuseColor.rgb, vHlkLit ), hlkGlass );
  totalEmissiveRadiance += hlkGlow * vHlkLit;
}
#else
totalEmissiveRadiance += hlkGlow;
#endif`;

/**
 * Height fog (art-style.md, Sky and atmosphere): on top of three's distance fog, a
 * layer of dusk-teal mist hugs the street. Its density falls off exponentially
 * above `hlkHeightFogBase`, so the cobbles and doorsteps at the far end sink into
 * mist while the roofs keep their silhouettes against the sky.
 */
export const HEIGHT_FOG_UNIFORMS = {
  /** Extinction per meter of view distance at the base height. */
  hlkHeightFogDensity: { value: 0.03 },
  /** World height (m) where the mist is thickest. */
  hlkHeightFogBase: { value: 0 },
  /** Height (m) over which the mist thins to 37 %. */
  hlkHeightFogFalloff: { value: 2.5 },
};

/**
 * Moonlit mist (design.md, Fog): looking toward the moon, the fog color leans
 * toward `FOG_GLOW_TOKEN`, so the street end glows pale teal under the moon while
 * the fog everywhere else stays dusk-teal. Same falloff as the sky horizon
 * (skySettings.ts MOON_FOG_GLOW_POWER). `TimeOfDay` sets the direction and strength.
 */
export const FOG_GLOW_TOKEN: PaletteToken = 'mist';

export const FOG_GLOW_UNIFORMS = {
  hlkFogGlowColor: { value: paletteColor(FOG_GLOW_TOKEN) },
  /** Unit vector toward the moon. */
  hlkFogGlowDirection: { value: skyDirection(DEFAULT_SKY_SETTINGS.moonElevationDeg, DEFAULT_SKY_SETTINGS.moonAzimuthDeg) },
  /** 0 = plain fog color, 1 = full glow color straight at the moon. */
  hlkFogGlowStrength: { value: DEFAULT_SKY_SETTINGS.moonFogGlow },
  hlkFogGlowPower: { value: MOON_FOG_GLOW_POWER },
};

const FOG_PARS_VERTEX_GLSL =
  '#include <fog_pars_vertex>\nvarying float vHlkWorldY;\nvarying vec3 vHlkWorldPos;\n#ifdef HLK_LIGHT_POOLS\nvarying vec2 vHlkWorldXZ;\n#endif' +
  LAMP_VERTEX_PARS_GLSL;
const FOG_VERTEX_GLSL = /* glsl */ `#include <fog_vertex>
{
  vec4 hlkWorld = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
  hlkWorld = instanceMatrix * hlkWorld;
  #endif
  hlkWorld = modelMatrix * hlkWorld;
  vHlkWorldY = hlkWorld.y;
  vHlkWorldPos = hlkWorld.xyz;
  #ifdef HLK_LIGHT_POOLS
  vHlkWorldXZ = hlkWorld.xz;
  #endif
}${LAMP_VERTEX_GLSL}`;
const FOG_PARS_FRAGMENT_GLSL = /* glsl */ `#include <fog_pars_fragment>
varying float vHlkWorldY;
varying vec3 vHlkWorldPos;
uniform float hlkHeightFogDensity;
uniform float hlkHeightFogBase;
uniform float hlkHeightFogFalloff;
uniform vec3 hlkFogGlowColor;
uniform vec3 hlkFogGlowDirection;
uniform float hlkFogGlowStrength;
uniform float hlkFogGlowPower;`;

/** three's fog_fragment plus the height layer. Both fogs combine like two filters in a row. */
export const HEIGHT_FOG_FRAGMENT_GLSL = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  float hlkHeight = exp( - max( vHlkWorldY - hlkHeightFogBase, 0.0 ) / hlkHeightFogFalloff );
  float hlkHeightFog = 1.0 - exp( - hlkHeightFogDensity * hlkHeight * vFogDepth );
  fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - hlkHeightFog );
  vec3 hlkViewDir = normalize( vHlkWorldPos - cameraPosition );
  float hlkFogGlow = hlkFogGlowStrength * pow( max( dot( hlkViewDir, hlkFogGlowDirection ), 0.0 ), hlkFogGlowPower );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( fogColor, hlkFogGlowColor, hlkFogGlow ), fogFactor );
#endif`;

/** CPU copy of the combined fog factor (distance FogExp2 plus height fog), for tests and tuning. */
export function fogFactorAt(
  distance: number,
  worldY: number,
  fogDensity: number,
  height: { density: number; base: number; falloff: number },
): number {
  const distanceFog = 1 - Math.exp(-((fogDensity * distance) ** 2));
  const layer = Math.exp(-Math.max(worldY - height.base, 0) / height.falloff);
  const heightFog = 1 - Math.exp(-height.density * layer * distance);
  return 1 - (1 - distanceFog) * (1 - heightFog);
}

/**
 * Viewmodel mask (`HLK_VIEWMODEL`): the first person weapon writes alpha 0 into the scene buffer.
 * It is drawn in its own pass over the street, after the depth is cleared, so the screen space ink
 * lines (computed from the street's depth and normals) would cross it. `InkOutlineEffect` reads the
 * alpha and draws no street lines where it is 0; everything in the street writes alpha 1.
 */
export const VIEWMODEL_MASK_GLSL = '#include <dithering_fragment>\n#ifdef HLK_VIEWMODEL\ngl_FragColor.a = 0.0;\n#endif';

/** Bumped whenever the shader patch changes, so three never reuses an old program. */
export const TOON_PROGRAM_CACHE_KEY =
  'hlk-toon-hard-hemi-shadow-band-remap-height-fog-moon-glow-light-pools-glow-pools-character-rim-wall-pools-viewmodel-mask-lamp';

/** The parts of three's shader object the patch touches. */
export interface ToonShader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, { value: unknown }>;
}

/**
 * `onBeforeCompile` for every toon material.
 * - Hard hemisphere: the gradient map only bands direct lights. Three adds hemisphere
 *   light as a smooth gradient on top, which blurs the bands on curved shapes, so the
 *   ambient is split into two hard tones instead.
 * - Shadow band: directional shadows tint toward night-navy instead of removing the
 *   light (see TOON_SHADOW_TINT). Emissive light is kept out of the tint.
 * - Atlas remap: with `remap`, atlas texels snap to palette tokens (atlasRemap.ts).
 * - Height fog: a ground hugging mist layer on top of the distance fog.
 * - Characters (`HLK_CHARACTER`): lantern light lifts the albedo neutrally and shows
 *   as a thin warm rim on the edges facing the lantern (CHARACTER_LIGHT_UNIFORMS).
 * - Walls and props (neither flag): lantern light in two hard bands round each lantern
 *   (lanternLights.ts WALL_POOL_UNIFORMS) instead of its smooth falloff.
 */
export function patchToonShader(shader: ToonShader, remap: AtlasRemapUniforms | null = null): void {
  // Function replacements, so "$" in three's chunks is never read as a pattern.
  shader.vertexShader = shader.vertexShader
    .replace('#include <fog_pars_vertex>', () => FOG_PARS_VERTEX_GLSL)
    .replace('#include <fog_vertex>', () => FOG_VERTEX_GLSL);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_pars_begin>', () => HARD_HEMISPHERE_LIGHTS_CHUNK)
    .replace('#include <fog_pars_fragment>', () => FOG_PARS_FRAGMENT_GLSL)
    .replace('#include <map_fragment>', () => MAP_REMAP_GLSL)
    .replace('#include <emissivemap_fragment>', () => EMISSIVE_GLOW_GLSL)
    .replace('#include <lights_fragment_begin>', () => SHADOW_LIGHTS_CHUNK)
    .replace('#include <opaque_fragment>', () => SHADOW_BAND_GLSL)
    .replace('#include <fog_fragment>', () => HEIGHT_FOG_FRAGMENT_GLSL)
    .replace('#include <dithering_fragment>', () => VIEWMODEL_MASK_GLSL)
    .replace('void main() {', () => LAMP_FRAGMENT_PARS_GLSL + FRAGMENT_PARS_GLSL);
  shader.uniforms['hlkShadowTint'] = TOON_SHADOW_UNIFORMS.hlkShadowTint;
  shader.uniforms['hlkShadowStrength'] = TOON_SHADOW_UNIFORMS.hlkShadowStrength;
  shader.uniforms['hlkHeightFogDensity'] = HEIGHT_FOG_UNIFORMS.hlkHeightFogDensity;
  shader.uniforms['hlkHeightFogBase'] = HEIGHT_FOG_UNIFORMS.hlkHeightFogBase;
  shader.uniforms['hlkHeightFogFalloff'] = HEIGHT_FOG_UNIFORMS.hlkHeightFogFalloff;
  shader.uniforms['hlkFogGlowColor'] = FOG_GLOW_UNIFORMS.hlkFogGlowColor;
  shader.uniforms['hlkFogGlowDirection'] = FOG_GLOW_UNIFORMS.hlkFogGlowDirection;
  shader.uniforms['hlkFogGlowStrength'] = FOG_GLOW_UNIFORMS.hlkFogGlowStrength;
  shader.uniforms['hlkFogGlowPower'] = FOG_GLOW_UNIFORMS.hlkFogGlowPower;
  shader.uniforms['hlkPools'] = LIGHT_POOL_UNIFORMS.hlkPools;
  shader.uniforms['hlkPoolCount'] = LIGHT_POOL_UNIFORMS.hlkPoolCount;
  shader.uniforms['hlkPoolColor'] = LIGHT_POOL_UNIFORMS.hlkPoolColor;
  shader.uniforms['hlkPoolStrength'] = LIGHT_POOL_UNIFORMS.hlkPoolStrength;
  shader.uniforms['hlkPoolShape'] = LIGHT_POOL_UNIFORMS.hlkPoolShape;
  shader.uniforms['hlkRimColor'] = CHARACTER_LIGHT_UNIFORMS.hlkRimColor;
  shader.uniforms['hlkRimEdge'] = CHARACTER_LIGHT_UNIFORMS.hlkRimEdge;
  shader.uniforms['hlkRimLight'] = CHARACTER_LIGHT_UNIFORMS.hlkRimLight;
  shader.uniforms['hlkCharacterLift'] = CHARACTER_LIGHT_UNIFORMS.hlkCharacterLift;
  shader.uniforms['hlkLampOffColor'] = LAMP_UNIFORMS.hlkLampOffColor;
  shader.uniforms['hlkWallPoolColor'] = WALL_POOL_UNIFORMS.hlkWallPoolColor;
  shader.uniforms['hlkWallPoolLevels'] = WALL_POOL_UNIFORMS.hlkWallPoolLevels;
  shader.uniforms['hlkWallPoolStrength'] = WALL_POOL_UNIFORMS.hlkWallPoolStrength;
  shader.uniforms['hlkLanternFull'] = WALL_POOL_UNIFORMS.hlkLanternFull;
  if (remap) {
    shader.uniforms['hlkRemapFrom'] = remap.hlkRemapFrom;
    shader.uniforms['hlkRemapTo'] = remap.hlkRemapTo;
    shader.uniforms['hlkRemapCount'] = remap.hlkRemapCount;
  }
}

/** Token used when a source material has no color at all. */
const FALLBACK_TOKEN: PaletteToken = 'bone';

let ramp: DataTexture | null = null;

/** Builds a new 3 pixel ramp texture. Prefer `getToonRamp()`, which is shared. */
export function createToonRamp(): DataTexture {
  const texture = new DataTexture(Uint8Array.from(TOON_RAMP_STEPS), TOON_RAMP_STEPS.length, 1, RedFormat);
  texture.name = 'toon-ramp';
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  // One byte per pixel: rows are not 4 byte aligned.
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The single ramp texture shared by every toon material. */
export function getToonRamp(): DataTexture {
  ramp ??= createToonRamp();
  return ramp;
}

/** Fields read from the original material. All optional: any material type is accepted. */
interface SourceMaterialFields {
  color?: Color;
  map?: Texture | null;
  emissive?: Color;
  emissiveMap?: Texture | null;
  emissiveIntensity?: number;
  vertexColors?: boolean;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  side?: Side;
}

export interface ToonMaterialOptions {
  /**
   * Ground material: lit by the flat lantern pools (lightPools.ts) instead of the
   * point lights. For cobbles, curbs and sidewalk slabs.
   */
  lightPools?: boolean;
  /**
   * Character material (skeletons, enemies, ghosts): lantern light keeps the albedo's
   * own color and shows only as a thin warm rim (see CHARACTER_LIGHT_UNIFORMS).
   */
  character?: boolean;
  /**
   * First person viewmodel material (the Lantern Blaster): its own instances, drawn only in the
   * viewmodel scene, writing the viewmodel mask (see VIEWMODEL_MASK_GLSL). With vertex colors the
   * vertices carry the palette colors, so the tint stays white.
   */
  viewmodel?: boolean;
  /**
   * Street lamp material (entities/StreetLamps.ts): the glass and flame glow follow the per instance `hlkLit`
   * attribute (see `LAMP_OFF_TOKEN`). The mesh must carry that attribute.
   */
  lamp?: boolean;
}

const cache = new Map<string, MeshToonMaterial>();
const created = new WeakSet<Material>();

/** True for materials made by this module. */
export function isToonMaterial(material: Material): material is MeshToonMaterial {
  return created.has(material);
}

/**
 * Returns the shared toon material that replaces `source`. Sources with the same
 * map, palette colors and blend settings get the same material instance.
 */
export function getToonMaterial(
  source: Material,
  remapKey: AtlasRemapKey | null = null,
  options: ToonMaterialOptions = {},
): MeshToonMaterial {
  if (isToonMaterial(source)) return source;
  const lightPools = options.lightPools ?? false;
  // Ground pools win: a material is lit either by flat pools or as a character.
  const character = !lightPools && (options.character ?? false);
  const viewmodel = options.viewmodel ?? false;
  const lamp = options.lamp ?? false;

  const s = source as Material & SourceMaterialFields;
  const map = s.map ?? null;
  const vertexColors = s.vertexColors ?? false;
  // Only atlas colors are remapped; untextured colors already snap to the palette.
  const remap = map ? remapKey : null;
  // With an atlas map (or viewmodel vertex colors) the texture carries the color, so the tint stays white.
  const colorToken = map || (viewmodel && vertexColors) ? null : s.color ? nearestToken(s.color) : FALLBACK_TOKEN;
  // A black emissive color means no glow (three multiplies the emissive map by it).
  const emissiveToken = s.emissive && s.emissive.getHex() !== 0 ? nearestToken(s.emissive) : null;
  const emissiveMap = emissiveToken ? (s.emissiveMap ?? null) : null;
  const emissiveIntensity = emissiveToken ? (s.emissiveIntensity ?? 1) : 1;
  const transparent = s.transparent ?? false;
  const opacity = s.opacity ?? 1;
  const alphaTest = s.alphaTest ?? 0;
  const side = s.side ?? FrontSide;

  const key = [
    map?.uuid ?? '-',
    colorToken ?? 'white',
    emissiveMap?.uuid ?? '-',
    emissiveToken ?? '-',
    emissiveIntensity,
    transparent,
    opacity,
    alphaTest,
    side,
    vertexColors,
    remap ?? '-',
    lightPools ? 'pools' : '-',
    character ? 'character' : '-',
    viewmodel ? 'viewmodel' : '-',
    lamp ? 'lamp' : '-',
  ].join('|');

  const cached = cache.get(key);
  if (cached) return cached;

  const material = new MeshToonMaterial({
    name: `toon:${colorToken ?? map?.name ?? (vertexColors ? 'vertex' : 'map')}${remap ? `:${remap}` : ''}${lightPools ? ':pools' : ''}${character ? ':character' : ''}${viewmodel ? ':viewmodel' : ''}${lamp ? ':lamp' : ''}`,
    gradientMap: getToonRamp(),
    map,
    color: colorToken ? paletteColor(colorToken) : new Color(0xffffff), // palette-guard-ignore: identity tint, the atlas map carries the color
    emissiveMap,
    emissive: emissiveToken ? paletteColor(emissiveToken) : new Color(0x000000), // palette-guard-ignore: black emissive means no glow
    emissiveIntensity,
    transparent,
    opacity,
    alphaTest,
    side,
    // Cast shadows from the same faces that are drawn. Three defaults to back faces,
    // which made faces turned slightly away from the moon (still in the toon mid
    // band) test against their own depth: the heavy stripes. With front faces, lit
    // faces are cleared by the normal bias and faces turned away are reliably in shadow.
    shadowSide: side,
    vertexColors,
  });
  const remapUniforms = remap ? atlasRemapUniforms(remap) : null;
  if (remap) material.defines = { ...material.defines, HLK_ATLAS_REMAP: '' };
  if (lightPools) {
    material.defines = { ...material.defines, HLK_LIGHT_POOLS: '' };
    material.userData['lightPools'] = true;
  }
  if (character) {
    material.defines = { ...material.defines, HLK_CHARACTER: '' };
    material.userData['character'] = true;
  }
  if (viewmodel) {
    material.defines = { ...material.defines, HLK_VIEWMODEL: '' };
    material.userData['viewmodel'] = true;
  }
  if (lamp) {
    material.defines = { ...material.defines, HLK_LAMP: '' };
    material.userData['lamp'] = true;
  }
  material.onBeforeCompile = (shader) => patchToonShader(shader, remapUniforms);
  material.customProgramCacheKey = () => TOON_PROGRAM_CACHE_KEY;
  if (remap) material.userData['atlasRemap'] = remap;
  created.add(material);
  cache.set(key, material);
  return material;
}

export interface ToonifyOptions {
  /**
   * Dispose the replaced materials. Default true. Textures are never disposed,
   * because the toon materials reuse the atlas maps.
   */
  disposeOld?: boolean;
  /** Atlas remap table for textured materials (see atlasRemap.ts). Default none. */
  remap?: AtlasRemapKey;
  /** Per mesh name overrides of `remap`, for kits whose parts share atlas colors (a door in a wall). */
  meshRemap?: Readonly<Record<string, AtlasRemapKey>>;
  /** Ground kit: lantern pools instead of point lights (see `ToonMaterialOptions`). */
  lightPools?: boolean;
  /** Character model: lantern light shows only as a rim (see `ToonMaterialOptions`). */
  character?: boolean;
  /** Street lamp model: the glass glow follows the per instance `hlkLit` attribute (see `ToonMaterialOptions`). */
  lamp?: boolean;
}

function isMesh(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true;
}

/**
 * Replaces every material on every mesh under `root` (including `root`) with
 * the shared toon material. Handles material arrays. Safe to call twice.
 */
export function toonify<T extends Object3D>(root: T, options: ToonifyOptions = {}): T {
  const disposeOld = options.disposeOld ?? true;
  const replaced = new Set<Material>();

  const convert = (material: Material, remap: AtlasRemapKey | null): MeshToonMaterial => {
    const toon = getToonMaterial(material, remap, {
      lightPools: options.lightPools ?? false,
      character: options.character ?? false,
      lamp: options.lamp ?? false,
    });
    if (toon !== material) replaced.add(material);
    return toon;
  };

  root.traverse((object) => {
    if (!isMesh(object)) return;
    const remap = options.meshRemap?.[object.name] ?? options.remap ?? null;
    object.material = Array.isArray(object.material)
      ? object.material.map((material) => convert(material, remap))
      : convert(object.material, remap);
  });

  if (disposeOld) {
    for (const material of replaced) material.dispose();
  }
  return root;
}

/** Disposes every cached toon material and the shared ramp. For teardown and tests. */
export function disposeToonMaterials(): void {
  for (const material of cache.values()) material.dispose();
  cache.clear();
  ramp?.dispose();
  ramp = null;
}
