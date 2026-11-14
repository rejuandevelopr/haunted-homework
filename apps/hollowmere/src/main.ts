import {
  Box3,
  BoxGeometry,
  FogExp2,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Timer,
  TorusKnotGeometry,
  Vector3,
} from 'three';
import { createKeyLight } from './render/lighting';
import { paletteColor } from './render/palette';
import { Renderer } from './render/Renderer';
import { Sky } from './render/Sky';
import { NIGHT, TIME_OF_DAY_SCRUB_RATE, TimeOfDay } from './render/timeOfDay';
import { toonify } from './render/toonMaterials';

const container = document.getElementById('app');
if (!container) throw new Error('Missing #app container');

const scene = new Scene();
// Fallback only: the sky dome covers the whole background.
scene.background = paletteColor('ink-night');

const sky = new Sky();
scene.add(sky);

const camera = new PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 1.6, 5);
camera.lookAt(0, 1, 0);

const renderer = new Renderer(container, scene, camera);

// Temporary look check scene until the street scene builder lands (task 6):
// toon shapes for the outlines and shadows, an emissive candle for the bloom.
const knot = new Mesh(new TorusKnotGeometry(0.8, 0.25, 96, 16), new MeshStandardMaterial({ color: paletteColor('bone') }));
knot.position.set(0, 1.4, 0);

const crate = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: paletteColor('pumpkin') }));
crate.position.set(-2, 0.5, 0.5);
crate.rotation.y = 0.6;

const candle = new Mesh(
  new SphereGeometry(0.25, 16, 12),
  new MeshStandardMaterial({ color: paletteColor('candle'), emissive: paletteColor('candle'), emissiveIntensity: 3 }),
);
candle.position.set(2, 0.6, 0.5);

const ground = new Mesh(new PlaneGeometry(20, 20), new MeshStandardMaterial({ color: paletteColor('stone-blue') }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;

for (const prop of [knot, crate]) {
  prop.castShadow = true;
  prop.receiveShadow = true;
}
// The candle is a light source: it casts no shadow.

scene.add(toonify(knot), toonify(crate), toonify(candle), toonify(ground));

// Fog, ambient and the key light (moon at night, sun at sunrise). Their colors,
// strengths and the key light direction all come from the time of day.
// Warm colors (candle, pumpkin) stay for lanterns and candles so light pools
// stand out against the cool night.
const fog = new FogExp2(paletteColor('dusk-teal'));
scene.fog = fog;
const hemisphere = new HemisphereLight();
const keyLight = createKeyLight();
scene.add(hemisphere, keyLight, keyLight.target);

// The play area: every shadow caster and receiver. The shadow frustum is fitted to
// it, so its texels are spent only where the player can see shadows.
const shadowArea = new Box3(new Vector3(-10, 0, -10), new Vector3(10, 3, 10));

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
  knot.rotation.y += delta * 0.5;
  renderer.render(delta);
});
