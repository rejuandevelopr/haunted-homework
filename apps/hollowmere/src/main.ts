import type { QuestionPack } from '@hlk/kit';
import { FogExp2, HemisphereLight, PerspectiveCamera, Scene, Timer } from 'three';
import { AssetLoader } from './core/AssetLoader';
import { Blaster } from './entities/Blaster';
import { EnemyPreview } from './entities/EnemyPreview';
import { buildBlasterModel, createBlasterMaterials } from './entities/models/blasterModel';
import { PlayerController } from './entities/PlayerController';
import { PlayerInput } from './entities/PlayerInput';
import { LOOK_SENSITIVITY } from './entities/playerMath';
import { TitleFlyThrough } from './entities/TitleFlyThrough';
import { loadSignFont } from './entities/SignAtlas';
import { Vfx } from './entities/Vfx';
import { Wisps } from './entities/Wisps';
import { loadScrollFont, WorldScroll } from './entities/WorldScroll';
import { CameraAim } from './game/CameraAim';
import { Game } from './game/Game';
import { QuestionPresenter } from './game/QuestionPresenter';
import { randomSeed } from './game/SessionHost';
import { buildColliders } from './level/colliders';
import { parseLayout } from './level/layout';
import { buildLevel } from './level/SceneBuilder';
import {
  SPAWN,
  STREET_COBBLES,
  STREET_SCROLL_ANCHOR,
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
import { createSafeStorage, loadSettings, saveSettings } from './rules/storage';
import { ExplanationCard } from './ui/ExplanationCard';
import { Hud } from './ui/Hud';
import { Menus } from './ui/screens/Menus';

/**
 * Builds the town and starts the game. `boot.ts` calls this once the pack passed `validatePack`.
 * This function builds the views and runs the one animation loop. Everything that moves in the
 * game, and every rule, lives in `Game` and the kit.
 */
export async function startGame(pack: QuestionPack): Promise<void> {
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
  // The Lantern Blaster, drawn last with the depth cleared, so it never clips into a wall.
  const viewmodel = new Scene();
  const renderer = new Renderer(container, scene, camera, { overlay, viewmodel });

  // The HUD over the canvas. `Game` writes it every frame through its change only setters.
  // One root element, so screenshot mode can hide it.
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
  // The sign font loads with the models, so the first answer signs are measured and drawn with it.
  const [level, skeleton] = await Promise.all([
    buildLevel(layout, assets, { cobbles: STREET_COBBLES }),
    EnemyPreview.load(assets),
    loadSignFont(),
    loadScrollFont(),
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

  // The comic sprites of a correct burst and a wrong puff: one pool, one instanced draw, in the overlay
  // (no ink lines on sprites). Empty until an answer is given.
  const vfx = new Vfx();
  overlay.add(vfx.object);

  // The explanation card lives in the HUD layer, so it stays outside the simulation time scale.
  const card = new ExplanationCard(hud.root);

  // The Lantern Blaster at the bottom right, lit like the street around it, and the shot: the camera
  // ray against the targets, stopped by the street's colliders.
  const blaster = new Blaster(camera, buildBlasterModel(createBlasterMaterials()), { hemisphere, keyLight });
  viewmodel.add(blaster.object);
  const aim = new CameraAim(camera, colliders.bvh);

  // The Answer Wisps: two instanced meshes (bodies and signs) and the shared sign atlas. Hidden until
  // a multiple choice question is presented.
  const wisps = new Wisps(camera);
  scene.add(wisps.object);

  // The world parchment over the street: one plane with the prompt on a canvas texture, redrawn
  // only when a question is presented. Hidden until then.
  const worldScroll = new WorldScroll(camera);
  worldScroll.placeAt(...STREET_SCROLL_ANCHOR);
  scene.add(worldScroll.mesh);

  // Warm up the hidden wisp and parchment meshes once at load: compile their shaders and upload their
  // canvas textures now, so presenting the first question does not stall on it.
  const warmMeshes = [wisps.bodies, wisps.signs, worldScroll.mesh];
  for (const mesh of warmMeshes) mesh.visible = true;
  renderer.webgl.compile(scene, camera);
  renderer.webgl.initTexture(wisps.atlas.texture);
  renderer.webgl.initTexture(worldScroll.texture);
  for (const mesh of warmMeshes) mesh.visible = false;
  // The sprite shader too: compile it with one sprite shown, then empty the pool again.
  vfx.puffWrong(0, 0, 0);
  renderer.webgl.compile(overlay, camera);
  vfx.clear();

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

  // Dev only: F3 overlay, P screenshot mode, T time of day scrub, ?cam=, ?seed=, ?perf=1,
  // window.__player and window.__game. Vite drops this branch and the chunk from production builds.
  let dev: DevTools | null = null;
  let game: Game | null = null;
  if (import.meta.env.DEV) {
    const { installDevTools } = await import('./debug/devTools');
    dev = installDevTools({ renderer, hud, player, camera, timeOfDay, wisps, game: () => game });
  }

  const storage = createSafeStorage();
  const settings = loadSettings(storage);

  // The pointer lock hint shows in play while the mouse is not locked: the lock was refused, or the player
  // resumed with the keyboard (requirement 4.3). Keyboard play works either way.
  let lockPending = false;
  const syncLockHint = (): void => {
    const playing = game?.screen === 'playing' || game?.screen === 'explanation';
    lockHint?.toggleAttribute('hidden', !playing || input.isLocked || lockPending || dev?.freeCamera === true);
  };

  const input = new PlayerInput(player, renderer.canvas, {
    sensitivity: LOOK_SENSITIVITY * settings.sensitivity,
    onLockChange: (locked) => {
      game?.onLockChange(locked);
      syncLockHint();
    },
  });

  // A run starts at the gate end of the street, at night. Every Play, restart and Play again gets a new
  // seed. In dev builds `?seed=<n>` fixes the seed of the first run only, so a restart is still new.
  let devSeed = dev?.seed ?? null;
  const newSeed = (): number => {
    if (devSeed === null) return randomSeed();
    const seed = devSeed;
    devSeed = null;
    return seed;
  };

  // Shows each question: the prompt on the world parchment and in the HUD scroll, and its wisps.
  const presenter = new QuestionPresenter({
    wisps,
    scroll: worldScroll,
    hud,
    highContrast: () => game?.currentSettings.highContrast ?? settings.highContrast,
  });

  game = new Game({
    pack,
    hud,
    player,
    weapon: blaster,
    aim,
    wisps,
    presenter,
    vfx,
    card,
    renderer,
    world: {
      update(simDt, elapsed) {
        skeleton.update(simDt);
        sky.update(elapsed);
        embers.update(elapsed);
        lanternLights.update(camera.position);
        worldScroll.update();
      },
    },
    titleCamera: new TitleFlyThrough(camera),
    platform: {
      lockSupported: () => input.lockSupported,
      requestLock: () => {
        lockPending = true;
        syncLockHint();
        return input.requestLock().finally(() => {
          lockPending = false;
          syncLockHint();
        });
      },
      releaseLock: () => input.releaseLock(),
      applySettings: (next) => {
        saveSettings(storage, next);
        input.setSensitivity(LOOK_SENSITIVITY * next.sensitivity);
      },
      placeAtStart: () => {
        player.teleport(SPAWN[0], SPAWN[2], 0, 0);
        timeOfDay.set(NIGHT);
      },
    },
    newSeed,
    settings,
    dev,
  });
  game.router.attach(window, document);

  // Menus follow the screen state. The street shows behind the title, so the HUD is hidden there.
  const menus = new Menus({
    parent: document.body,
    packTitle: pack.title,
    actions: game,
    settings: () => game?.currentSettings ?? settings,
  });
  game.onScreenChange = (state) => {
    menus.show(state);
    hud.setVisible(!(state.name === 'title' || (state.name === 'settings' && state.returnTo === 'title')));
    syncLockHint();
  };

  const resize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    embers.setResolution(renderer.canvas.height, camera.fov);
  };
  window.addEventListener('resize', resize);
  resize();

  // The title screen opens first. In dev builds `?screen=play` skips it.
  game.start();
  if (dev?.startScreen === 'play') game.play();

  const loop = game;
  const timer = new Timer();
  renderer.webgl.setAnimationLoop((time: number) => {
    timer.update(time);
    loop.frame(timer.getDelta());
  });
}
