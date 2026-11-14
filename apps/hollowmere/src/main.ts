import {
  BoxGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Timer,
  TorusKnotGeometry,
} from 'three';
import { paletteColor } from './render/palette';
import { Renderer } from './render/Renderer';
import { Sky } from './render/Sky';
import { toonify } from './render/toonMaterials';

const container = document.getElementById('app');
if (!container) throw new Error('Missing #app container');

const scene = new Scene();
// Fallback only: the sky dome covers the whole background.
scene.background = paletteColor('night-deep');

const sky = new Sky();
scene.add(sky);

const camera = new PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 1.6, 5);
camera.lookAt(0, 1, 0);

const renderer = new Renderer(container, scene, camera);

// Temporary look check scene until the street scene builder lands (task 6):
// toon shapes for the outlines, an emissive candle for the bloom.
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

const ground = new Mesh(new PlaneGeometry(20, 20), new MeshStandardMaterial({ color: paletteColor('dusk-plum') }));
ground.rotation.x = -Math.PI / 2;

scene.add(toonify(knot), toonify(crate), toonify(candle), toonify(ground));

// Cool moon key light (art-style.md). Warm colors (candle, pumpkin) are kept for
// lanterns and candles so light pools stand out against the cool night.
// The light comes from the painted moon, so shadows agree with the sky.
const moon = new DirectionalLight(paletteColor('moonlight'), 2);
moon.position.copy(sky.moonDirection).multiplyScalar(10);
scene.add(moon, new HemisphereLight(paletteColor('night-purple'), paletteColor('dusk-plum'), 1));

const resize = (): void => renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
window.addEventListener('resize', resize);
resize();

const timer = new Timer();
renderer.webgl.setAnimationLoop((time: number) => {
  timer.update(time);
  const delta = timer.getDelta();
  sky.update(timer.getElapsed());
  knot.rotation.y += delta * 0.5;
  renderer.render(delta);
});
