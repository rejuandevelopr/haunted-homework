import type { QuestionPack } from '@hlk/kit';
import { FogExp2, HemisphereLight, PerspectiveCamera, Scene, Timer } from 'three';
import { AudioBus } from './audio/AudioBus';
import { Voice } from './audio/Voice';
import { playVoiceWithHowler } from './audio/voicePlayer';
import { bundledLessons } from './content/lessons';
import { AssetLoader } from './core/AssetLoader';
import { Blaster } from './entities/Blaster';
import { buildBlasterModel, createBlasterMaterials } from './entities/models/blasterModel';
import { PlayerController } from './entities/PlayerController';
import { PlayerInput } from './entities/PlayerInput';
import { MatchSpirits } from './entities/MatchSpirits';
import { OrderCandles } from './entities/OrderCandles';
import { PumpkinWarden } from './entities/PumpkinWarden';
import { Seeds } from './entities/Seeds';
import { LOOK_SENSITIVITY } from './entities/playerMath';
import { RuneAltar } from './entities/RuneAltar';
import { SkeletonPool } from './entities/SkeletonPool';
import { TitleFlyThrough } from './entities/TitleFlyThrough';
import { loadSignFont } from './entities/SignAtlas';
import { Vfx } from './entities/Vfx';
import { Wisps } from './entities/Wisps';
import { loadScrollFont, WorldScroll } from './entities/WorldScroll';
import { CameraAim } from './game/CameraAim';
import type { StartOptions } from './game/bootPlan';
import { Game, TITLE_ZONE, type GameZones } from './game/Game';
import { QuestionPresenter } from './game/QuestionPresenter';
import { randomSeed } from './game/SessionHost';
import { ZoneWorlds, type ZoneStage } from './game/ZoneWorlds';
import { ZONE_WORLDS } from './level/zoneWorlds';
import { SPAWN } from './level/street.layout';
import { createKeyLight } from './render/lighting';
import { paletteColor } from './render/palette';
import { Renderer } from './render/Renderer';
import { Sky } from './render/Sky';
import { NIGHT, TimeOfDay } from './render/timeOfDay';
import { FOG_GLOW_UNIFORMS, HEIGHT_FOG_UNIFORMS } from './render/toonMaterials';
import type { DevTools } from './debug/devTools';
import { TargetKind } from './rules/hitscan';
import { createSafeStorage, loadSettings, saveSettings } from './rules/storage';
import { LEVEL_ZONES, ZONES, type ZoneId } from './rules/zones';
import { ExplanationCard } from './ui/ExplanationCard';
import { Hud } from './ui/Hud';
import { Menus } from './ui/screens/Menus';
import { VictoryView } from './ui/VictoryView';
import { ZoneTransitionView } from './ui/ZoneTransitionView';

/**
 * Builds the town and starts the game. `boot.ts` calls this once the pack passed `validatePack`.
 * This function builds the views and runs the one animation loop. Everything that moves in the
 * game, and every rule, lives in `Game` and the kit.
 */
export async function startGame(pack: QuestionPack, options: StartOptions = {}): Promise<void> {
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

  // The comic sprites of a correct burst, a wrong puff and a skeleton's smoke: one pool, one instanced draw,
  // in the overlay (no ink lines on sprites). Empty until something happens.
  const vfx = new Vfx();
  overlay.add(vfx.object);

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

  // Every zone world is built by `ZoneWorlds`: its layout goes through the parser, then the scene builder,
  // the colliders, the lantern lights and the embers (design 6.1). Built worlds are cached and kept.
  const assets = new AssetLoader();
  const zoneWorlds = new ZoneWorlds(assets);
  // The first zone of the level that has a world (the Graveyard Gate) is where a run starts. The title
  // flies through Market Street (requirement 4.2), so that world is built too and stands behind the title.
  const firstZone = LEVEL_ZONES.find((zone) => zoneWorlds.has(zone.id));
  if (!firstZone) throw new Error('No zone world is defined.');
  const titleZone = zoneWorlds.has(TITLE_ZONE) ? TITLE_ZONE : firstZone.id;
  // The sign font loads with the models, so the first answer signs are measured and drawn with it.
  // The Pumpkin Warden's seeds fly in the overlay (no ink lines); the volley is thrown by the warden.
  const seeds = new Seeds(camera);
  const [titleWorld, , skeletons, warden] = await Promise.all([
    zoneWorlds.build(titleZone),
    zoneWorlds.build(firstZone.id),
    SkeletonPool.load(assets, { viewer: camera, vfx }),
    PumpkinWarden.load(assets, seeds),
    loadSignFont(),
    loadScrollFont(),
  ]);

  // The three skeletons of the zones that have them: hidden until the enemy director spawns one. Their
  // daze stars draw in the overlay, without ink lines.
  scene.add(skeletons.object);
  overlay.add(skeletons.stars.mesh);

  // The Pumpkin Warden of the Bell Tower: hidden in every other zone. His seeds draw in the overlay.
  scene.add(warden.object);
  overlay.add(seeds.mesh);

  // The player walks the zone: one BVH over every solid entry, capsule collision,
  // WASD and mouse look (click the canvas to lock the pointer). A zone change gives it the next world.
  const lockHint = document.getElementById('lock-hint');
  const player = new PlayerController(camera, {
    bvh: titleWorld.colliders.bvh,
    bounds: titleWorld.def.walkBounds,
    groundHeight: titleWorld.def.groundHeight,
  });

  // The explanation card lives in the HUD layer, so it stays outside the simulation time scale.
  const card = new ExplanationCard(hud.root);

  // The Lantern Blaster at the bottom right, lit like the street around it, and the shot: the camera
  // ray against the targets, stopped by the street's colliders.
  const blaster = new Blaster(camera, buildBlasterModel(createBlasterMaterials()), { hemisphere, keyLight });
  viewmodel.add(blaster.object);
  const aim = new CameraAim(camera, titleWorld.colliders.bvh);

  // The Answer Wisps: two instanced meshes (bodies and signs) and the shared sign atlas. Hidden until
  // a multiple choice question is presented.
  const wisps = new Wisps(camera);
  scene.add(wisps.object);

  // The three puzzle mechanics of the other question types (requirement 9): the rune altar (numeric), the
  // candle row (order) and the spirit chains (match). Each is hidden until the presenter shows it at the
  // station anchor of the current zone, and only one shows at a time.
  const runeAltar = new RuneAltar();
  const orderCandles = new OrderCandles();
  const matchSpirits = new MatchSpirits();
  scene.add(runeAltar.object, orderCandles.object, matchSpirits.object);

  // The world parchment over the street: one plane with the prompt on a canvas texture, redrawn
  // only when a question is presented. Hidden until then.
  const worldScroll = new WorldScroll(camera);
  scene.add(worldScroll.mesh);

  // The play area for the shadow map: the box around every layout entry, so the whole
  // zone casts and receives shadows. The frustum is fitted to it, and a zone change refits it.
  const shadowArea = titleWorld.level.bounds.clone();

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

  // What a zone swap touches: the scenes, the player, the shadow area and the time of day.
  const stage: ZoneStage = { scene, overlay, shadowArea, viewer: camera.position, player, timeOfDay };
  // `Game` swaps zones through this: the world into the scene, the player at its spawn, and the things
  // that follow the world (the shot's colliders and the world parchment).
  // Dev only (`?zone=4` before the Bell Tower is in the level): this world stands in for the first level zone.
  let previewZone: ZoneId | null = null;
  const standIn = (zone: ZoneId): ZoneId => (previewZone !== null && zone === firstZone.id ? previewZone : zone);
  const zones: GameZones = {
    has: (zone) => zoneWorlds.has(zone),
    isBuilt: (zone) => zoneWorlds.isBuilt(zone),
    build: (zone) => zoneWorlds.build(zone),
    activate: (requested) => {
      const zone = standIn(requested);
      const world = zoneWorlds.activate(zone, stage);
      if (zone !== requested) timeOfDay.set(ZONES.find((rule) => rule.id === zone)?.startTimeOfDay ?? NIGHT);
      aim.setColliders(world.colliders.bvh);
      worldScroll.placeAt(...world.def.scrollAnchor);
      // Skeletons walk this zone's floor, stop at its colliders and come from its spawn points.
      skeletons.setZone({
        bvh: world.colliders.bvh,
        bounds: world.def.walkBounds,
        groundHeight: world.def.groundHeight,
        spawns: world.def.skeletonSpawns,
      });
      // The warden stands on his landing in the Bell Tower, facing the spawn, and nowhere else.
      seeds.clear();
      seeds.setColliders(world.colliders.bvh);
      const boss = world.def.bossAnchor;
      if (boss) warden.placeAt(boss[0], boss[1], boss[2], world.def.spawn.x, world.def.spawn.z);
      warden.setActive(boss !== undefined);
    },
    wispArea: (zone) => ZONE_WORLDS[standIn(zone)]?.wispArea,
    // The doors belong to the built Crypt, so they keep their state while another zone is in the scene.
    cryptDoors: () => zoneWorlds.get('crypt')?.cryptDoors ?? null,
  };
  // The title world is in the scene before the warm up below, so its materials compile with it.
  zones.activate(titleZone);

  // Warm up the hidden wisp and parchment meshes once at load: compile their shaders and upload their
  // canvas textures now, so presenting the first question does not stall on it.
  const warmMeshes = [wisps.bodies, wisps.signs, worldScroll.mesh];
  for (const mesh of warmMeshes) mesh.visible = true;
  // The puzzle objects compile with their groups switched on for this one compile.
  const warmGroups = [runeAltar.object, orderCandles.object, matchSpirits.object];
  for (const group of warmGroups) group.visible = true;
  // The hidden skeletons, bone heap and daze stars compile now too, so the first spawn does not stall.
  skeletons.showForCompile(true);
  // The warden too (body, hulls, head with its crack shader, hat and scroll), so the Bell Tower does not stall.
  const wardenWasVisible = warden.object.visible;
  warden.object.visible = true;
  renderer.webgl.compile(scene, camera);
  warden.object.visible = wardenWasVisible;
  renderer.webgl.initTexture(wisps.atlas.texture);
  renderer.webgl.initTexture(worldScroll.texture);
  renderer.webgl.initTexture(warden.scrollTexture);
  for (const texture of [
    runeAltar.keypadTexture,
    runeAltar.slateTexture,
    orderCandles.atlas.texture,
    matchSpirits.atlas.texture,
  ]) {
    renderer.webgl.initTexture(texture);
  }
  for (const mesh of warmMeshes) mesh.visible = false;
  for (const group of warmGroups) group.visible = false;
  // The sprite shader too: compile it with one sprite shown, then empty the pool again.
  vfx.puffWrong(0, 0, 0);
  seeds.forceVisible(true);
  renderer.webgl.compile(overlay, camera);
  seeds.forceVisible(false);
  vfx.clear();
  skeletons.showForCompile(false);

  // Dev only: F3 overlay, P screenshot mode, T time of day scrub, ?cam=, ?seed=, ?zone=, ?perf=1,
  // window.__player and window.__game. Vite drops this branch and the chunk from production builds.
  let dev: DevTools | null = null;
  let game: Game | null = null;
  if (import.meta.env.DEV) {
    const { installDevTools } = await import('./debug/devTools');
    dev = installDevTools({
      renderer,
      hud,
      player,
      camera,
      timeOfDay,
      wisps,
      skeletons,
      warden,
      seeds,
      hasZoneWorld: (zone) => zoneWorlds.has(zone),
      game: () => game,
    });
    // `?zone=<n>` starts in a later zone: build its world now, so the first run does not wait for it.
    const devZone = dev.startZone === null ? undefined : LEVEL_ZONES[dev.startZone];
    if (devZone !== undefined) await zoneWorlds.build(devZone.id);
    if (dev.previewZone !== null) {
      await zoneWorlds.build(dev.previewZone);
      previewZone = dev.previewZone;
    }
  }

  const storage = createSafeStorage();
  const settings = loadSettings(storage);

  // Sound: the files load now; nothing plays until the first click or key press (requirement 24.6). The listeners
  // stay until the browser lets the audio run, so a blocked first try is repeated on the next gesture.
  const audio = new AudioBus(settings.volume);
  const unlockAudio = (): void => {
    if (!audio.unlock()) return;
    window.removeEventListener('pointerdown', unlockAudio, true);
    window.removeEventListener('keydown', unlockAudio, true);
  };
  window.addEventListener('pointerdown', unlockAudio, true);
  window.addEventListener('keydown', unlockAudio, true);

  // Mortimer's live voice (POST /api/tts). Nothing is requested until the first line is spoken. Only a lesson the
  // server knows (a bundled one or a saved pack) has a voice.
  const voicePackId = options.remotePackId ?? options.bundledName ?? null;
  const voice = voicePackId === null ? null : new Voice({ packId: voicePackId, enabled: settings.voice, play: playVoiceWithHowler });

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

  // Shows each question: the prompt on the world parchment and in the HUD scroll, and the mechanic of its type.
  const presenter = new QuestionPresenter({
    wisps,
    altar: runeAltar,
    candles: orderCandles,
    spirits: matchSpirits,
    // The prompt also goes onto the warden's scroll (shown only in the Bell Tower).
    scroll: {
      show: (prompt, rematch) => {
        // In the Bell Tower the warden holds the question (requirement 16.1), so the floating parchment, which
        // would cover him, stays hidden. The HUD scroll and its Rematch tag still show.
        if (warden.visible) worldScroll.hide();
        else worldScroll.show(prompt, rematch);
        warden.setPrompt(prompt);
      },
      hide: () => worldScroll.hide(),
    },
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
    skeletons,
    card,
    zones,
    transitionView: new ZoneTransitionView(hud.root),
    // The Pumpkin Warden of the Bell Tower: shell cracks, volleys, seed hits and the candy burst of his defeat.
    boss: {
      setCrackStage: (stage) => warden.setCrackStage(stage),
      startVolley: () => warden.startVolley(),
      seedContact: () => seeds.contact(),
      defeat: (out) => {
        warden.defeat(out);
        seeds.clear();
      },
      reset: () => {
        warden.reset();
        seeds.clear();
      },
      // Relaxed mode switched on during the fight: no volley and no seeds, the shell keeps its cracks.
      calm: () => {
        warden.calm();
        seeds.clear();
      },
    },
    victoryView: new VictoryView(hud.root),
    // The night turns to sunrise with every counted answer, and each completed zone lights its street lamps.
    timeOfDay,
    lamps: { setLit: (mask, instant) => zoneWorlds.setLampMask(mask, instant) },
    // The shot target turns white for 0.1 s through its instance color. Each view owns its own target kind.
    hitFlash: {
      set: (kind, ref, on) => {
        if (kind === TargetKind.Wisp) wisps.setHitFlash(ref, on);
        else if (kind === TargetKind.Candle) orderCandles.setHitFlash(ref, on);
        else if (kind === TargetKind.LeftSpirit) matchSpirits.setHitFlash(false, ref, on);
        else if (kind === TargetKind.RightSpirit) matchSpirits.setHitFlash(true, ref, on);
      },
    },
    renderer,
    world: {
      update(simDt, elapsed) {
        sky.update(elapsed);
        // The embers and the lantern lights of the world that is in the scene.
        zoneWorlds.update(elapsed, camera.position);
        worldScroll.update();
        // The Pumpkin Warden and his seeds (`Game` starts a volley on a wrong answer in the Bell Tower).
        warden.update(simDt);
        seeds.update(simDt);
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
        audio.setVolume(next.volume);
        voice?.setEnabled(next.voice);
      },
      // The sky goes back to night (or to the start time of a zone the dev `?zone=` chose); `zones.activate`
      // then puts the player at the spawn of that zone.
      placeAtStart: (startTimeOfDay) => {
        timeOfDay.set(startTimeOfDay ?? NIGHT);
      },
    },
    newSeed,
    settings,
    dev,
    audio,
    ...(voice !== null ? { voice } : {}),
  });
  game.router.attach(window, document);

  // Menus follow the screen state. The street shows behind the title, so the HUD is hidden there.
  const menus = new Menus({
    parent: document.body,
    packTitle: pack.title,
    actions: game,
    settings: () => game?.currentSettings ?? settings,
    // "Try Séance Tutor" exists only when VITE_SEANCE_URL is set; a remote pack goes along by id.
    seanceUrl: import.meta.env.VITE_SEANCE_URL ?? '',
    remotePackId: options.remotePackId ?? null,
    lessons: bundledLessons(),
    currentLesson: options.bundledName ?? null,
    ...(options.pickerNotice !== undefined ? { pickerNotice: options.pickerNotice } : {}),
  });
  game.onScreenChange = (state) => {
    menus.show(state);
    // The title has its own full screen; the HUD would only show through the veil. The results keep only the
    // subtitle band, for Mortimer's closing line (requirement 25.6).
    const hideHud = state.name === 'title' || (state.name === 'settings' && state.returnTo === 'title');
    hud.setVisible(!hideHud);
    hud.setSubtitleOnly(state.name === 'results');
    syncLockHint();
  };

  const resize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    zoneWorlds.setEmberResolution(renderer.canvas.height, camera.fov);
  };
  window.addEventListener('resize', resize);
  resize();

  // The title screen opens first. In dev builds `?screen=play` skips it.
  game.start();
  if (dev?.startScreen === 'play') game.play();
  else if (dev?.startScreen === 'results') dev.showResults();

  // With the first zone ready and the title up, the later zones build in the background, one at a time
  // in idle time (design 6.1). A zone that is still building at its transition holds on black.
  void zoneWorlds.buildLater(ZONES.map((zone) => zone.id));

  const loop = game;
  const timer = new Timer();
  renderer.webgl.setAnimationLoop((time: number) => {
    timer.update(time);
    loop.frame(timer.getDelta());
  });
}
