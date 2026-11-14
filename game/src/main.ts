import { Color, Mesh, MeshNormalMaterial, PerspectiveCamera, Scene, TorusKnotGeometry, WebGLRenderer } from 'three';

const container = document.getElementById('app');
if (!container) throw new Error('Missing #app container');

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color('#1E1430');

const camera = new PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 0, 4);

const knot = new Mesh(new TorusKnotGeometry(1, 0.3, 96, 16), new MeshNormalMaterial());
scene.add(knot);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop((time: number) => {
  knot.rotation.y = time * 0.001;
  renderer.render(scene, camera);
});
