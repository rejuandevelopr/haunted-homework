import { FogExp2, HemisphereLight, PerspectiveCamera, Scene, Timer } from 'three';
import { AssetLoader } from './core/AssetLoader';
import { EnemyPreview } from './entities/EnemyPreview';
import { PlayerController } from './entities/PlayerController';
import { PlayerInput } from './entities/PlayerInput';
import { buildColliders } from './level/colliders';
import { parseLayout } from './level/layout';
import { buildLevel } from './level/SceneBuilder';
import {
  SPAWN,
  STREET_COBBLES,
  STREET_LAYOUT,
  STREET_LAYOUT_BOUNDS,
  STREET_WALK_BOUNDS,
  walkHeight,
} from './level/street.layout';
import { Embers } from './render/Embers';
import { LanternLights } from './render/lanternLights';
import { DEFAULT_LIGHT_POOLS, setLightPools } from './render/lightPools';
import { createKeyLight } from './render/lighting';
import { paletteColor } from './render/palette';
import { Renderer } from './render/Renderer';
import { Sky } from './render/Sky';
import { NIGHT, TimeOfDay } from './render/timeOfDay';
import { FOG_GLOW_UNIFORMS, HEIGHT_FOG_UNIFORMS } from './render/toonMaterials';
import type { DevTools } from './debug/devTools';
import { Hud } from './ui/Hud';

const container = document.getElementById('app');
if (!container) throw new Error('Missing #app container');

const scene = new Scene();
// Fallback only: the sky dome covers the whole background.
scene.background = paletteColor('ink-night');

const sky = new Sky();
scene.add(sky);

// Spawn at the graveyard gate end, eye height 1.6 m, looking down the street toward the moon.
const camera = new PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(...SPAWN);
camera.rotation.set(0, 0, 0, 'YXZ');

// Glowing particles, drawn after the normal pass so they never get ink lines.
const overlay = new Scene();
const renderer = new Renderer(container, scene, camera, { overlay });

// Static HUD mockup over the canvas. One root element, so screenshot mode can hide it.
const hud = new Hud();

// Fog, ambient and the key light (moon at night, sun at sunrise). Their colors,
// strengths and the key light direction all come from the time of day.
const fog = new FogExp2(paletteColor('dusk-teal'));
scene.fog = fog;
const hemisphere = new HemisphereLight();
const keyLight = createKeyLight();
scene.add(hemisphere, keyLight, keyLight.target);

// Every layout passes the parser before it reaches the scene builder.
const layout = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
const assets = new AssetLoader();
const [level, skeleton] = await Promise.all([
  buildLevel(layout, assets, { cobbles: STREET_COBBLES }),
  EnemyPreview.load(assets),
]);
scene.add(level.root);
// A flat warm pool on the street stones under every lantern, near or far, and a
// smaller one on the steps and stones around every jack o' lantern.
setLightPools(level.lightAnchors, 0, DEFAULT_LIGHT_POOLS, level.glowPools);

// One KayKit skeleton idling in the street, to judge how characters sit in the world.
scene.add(skeleton);

// The player walks the street: one BVH over every solid entry, capsule collision,
// WASD and mouse look (click the canvas to lock the pointer).
const colliders = buildColliders(layout);
const lockHint = document.getElementById('lock-hint');
const player = new PlayerController(camera, {
  bvh: colliders.bvh,
  bounds: STREET_WALK_BOUNDS,
  groundHeight: walkHeight,
});
new PlayerInput(player, renderer.canvas, {
  onLockChange: (locked) => lockHint?.toggleAttribute('hidden', locked),
});

// Warm light pools: point lights only at the lanterns nearest the camera; the rest
// glow through their emissive glass and bloom.
// Wall lanterns light from a little way out from their flame (SceneBuilder
// `POINT_LIGHT_OFFSETS`); walls and props draw that light as two hard pool bands
// round the lantern (lanternLights.ts `DEFAULT_WALL_POOLS`).
const lanternLights = new LanternLights(level.pointLights);
scene.add(lanternLights);
lanternLights.update(camera.position);

const embers = new Embers(level.lightAnchors);
overlay.add(embers);

// The play area for the shadow map: the box around every layout entry, so the whole
// street casts and receives shadows. The frustum is fitted to it.
const shadowArea = level.bounds.clone();

const timeOfDay = new TimeOfDay(
  {
    sky,
    fog,
    hemisphere,
    keyLight,
    shadowArea,
    heightFogDensity: HEIGHT_FOG_UNIFORMS.hlkHeightFogDensity,
    fogGlow: FOG_GLOW_UNIFORMS,
  },
  NIGHT,
);

// Dev only: F3 overlay, P screenshot mode, T time of day scrub, ?cam=, ?perf=1 and
// window.__player. Vite drops this branch and the chunk from production builds.
let dev: DevTools | null = null;
if (import.meta.env.DEV) {
  const { installDevTools } = await import('./debug/devTools');
  dev = installDevTools({ renderer, hud, player, camera, timeOfDay });
}

const resize = (): void => {
  renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  embers.setResolution(renderer.canvas.height, camera.fov);
};
window.addEventListener('resize', resize);
resize();

const timer = new Timer();
renderer.webgl.setAnimationLoop((time: number) => {
  timer.update(time);
  const delta = timer.getDelta();
  if (!dev?.freeCamera) player.update(delta);
  skeleton.update(delta);
  sky.update(timer.getElapsed());
  embers.update(timer.getElapsed());
  lanternLights.update(camera.position);
  renderer.render(delta);
  dev?.endFrame(delta);
});
