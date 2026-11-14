import { FogExp2, HemisphereLight, PerspectiveCamera, PointLight, Scene, Timer, type Vector3 } from 'three';
import { AssetLoader } from './core/AssetLoader';
import { parseLayout } from './level/layout';
import { buildLevel } from './level/SceneBuilder';
import { SPAWN, STREET_LAYOUT, STREET_LAYOUT_BOUNDS } from './level/street.layout';
import { createKeyLight } from './render/lighting';
import { paletteColor } from './render/palette';
import { Renderer } from './render/Renderer';
import { Sky } from './render/Sky';
import { NIGHT, TIME_OF_DAY_SCRUB_RATE, TimeOfDay } from './render/timeOfDay';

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

// Dev only: ?cam=x,y,z,yawDeg,pitchDeg places the camera (for look review screenshots).
if (import.meta.env.DEV) {
  const cam = new URLSearchParams(window.location.search).get('cam')?.split(',').map(Number);
  if (cam && cam.length === 5 && cam.every(Number.isFinite)) {
    const [x, y, z, yaw, pitch] = cam as [number, number, number, number, number];
    camera.position.set(x, y, z);
    camera.rotation.set((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ');
  }
}

const renderer = new Renderer(container, scene, camera);

// Fog, ambient and the key light (moon at night, sun at sunrise). Their colors,
// strengths and the key light direction all come from the time of day.
const fog = new FogExp2(paletteColor('dusk-teal'));
scene.fog = fog;
const hemisphere = new HemisphereLight();
const keyLight = createKeyLight();
scene.add(hemisphere, keyLight, keyLight.target);

/**
 * Warm light pools at every lantern (art-style.md: warm light only from lanterns and
 * candles). Task 7 replaces these with point lights for only the nearest lanterns.
 */
function addLightPools(anchors: readonly Vector3[]): void {
  for (const anchor of anchors) {
    const light = new PointLight(paletteColor('candle'), 12, 9, 2);
    light.position.copy(anchor);
    scene.add(light);
  }
}

// Every layout passes the parser before it reaches the scene builder.
const layout = parseLayout(STREET_LAYOUT, STREET_LAYOUT_BOUNDS);
const level = await buildLevel(layout, new AssetLoader());
scene.add(level.root);
addLightPools(level.lightAnchors);

// The play area for the shadow map: the box around every layout entry, so the whole
// street casts and receives shadows. The frustum is fitted to it.
const shadowArea = level.bounds.clone();

const timeOfDay = new TimeOfDay({ sky, fog, hemisphere, keyLight, shadowArea }, NIGHT);

// Debug: hold T to scrub time of day toward sunrise, Shift+T back toward night.
let scrubHeld = false;
let shiftHeld = false;
if (import.meta.env.DEV) {
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyT') scrubHeld = true;
    shiftHeld = event.shiftKey;
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'KeyT') scrubHeld = false;
    shiftHeld = event.shiftKey;
  });
  window.addEventListener('blur', () => {
    scrubHeld = false;
    shiftHeld = false;
  });
}

const resize = (): void => renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
window.addEventListener('resize', resize);
resize();

const timer = new Timer();
renderer.webgl.setAnimationLoop((time: number) => {
  timer.update(time);
  const delta = timer.getDelta();
  sky.update(timer.getElapsed());
  if (scrubHeld) timeOfDay.scrub((shiftHeld ? -1 : 1) * TIME_OF_DAY_SCRUB_RATE * delta);
  renderer.render(delta);
});
