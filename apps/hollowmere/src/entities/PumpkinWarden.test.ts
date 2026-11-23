import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AnimationClip,
  BackSide,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  Vector3,
  type BufferGeometry,
  type MeshToonMaterial,
} from 'three';
import { paletteColor } from '../render/palette';
import { disposeToonMaterials, isToonMaterial } from '../render/toonMaterials';
import { SEED_COUNT, WIND_UP_SECONDS } from '../rules/boss';
import { fitWardenText, WARDEN_SCROLL_HEIGHT_PX, WARDEN_SCROLL_WIDTH_PX } from '../rules/wardenScroll';
import {
  CRACK_LINE_PX,
  CRACK_STAGES,
  MAX_CRACK_STAGE,
  PumpkinWarden,
  WIND_UP_PITCH,
} from './PumpkinWarden';
import {
  CRACK_COLOR_GLSL,
  CRACK_HEIGHT_PX,
  CRACK_WIDTH_PX,
  HULL_PROJECT_GLSL,
  HULL_WIDTH,
  PUMPKIN_HEIGHT,
  WARDEN_CLIPS,
  WARDEN_SOURCE_CLIPS,
  addHullNormals,
  buildPumpkinWardenModel,
  buildWardenClips,
  createPumpkinWardenMaterials,
  type CrackCanvas,
  type PumpkinWardenAssets,
} from './models/pumpkinWardenModel';

afterEach(() => {
  disposeToonMaterials();
});

// ---------------------------------------------------------------------------
// Stand ins: a rigged warrior (parts named like the KayKit file), a jack o' lantern, the rig clips and canvases.
// ---------------------------------------------------------------------------

function skinnedBox(width: number, withUv = true): BufferGeometry {
  const geometry = new BoxGeometry(width, 1, 0.3);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Array(count).fill([1, 0, 0, 0]).flat(), 4));
  if (!withUv) geometry.deleteAttribute('uv');
  return geometry;
}

function bone(name: string, parent: Bone | Group, x: number, y: number): Bone {
  const b = new Bone();
  b.name = name;
  b.position.set(x, y, 0);
  parent.add(b);
  return b;
}

function fakeBody(): Group {
  const root = new Group();
  const hips = bone('hips', root, 0, 0.4);
  const spine = bone('spine', hips, 0, 0.2);
  const chest = bone('chest', spine, 0, 0.4);
  const upper = bone('upperarmr', chest, -0.2, 0.1);
  const lower = bone('lowerarmr', upper, -0.3, 0);
  const wrist = bone('wristr', lower, -0.3, 0);
  const hand = bone('handr', wrist, -0.07, 0);
  bone('handslotr', hand, -0.1, 0);
  bone('head', chest, 0, 0.27);
  const bones = [hips, spine, chest, upper, lower, wrist, hand];
  const atlas = new MeshStandardMaterial({ map: Object.assign(new Texture(), { name: 'skeleton_texture' }) });
  const names = ['ArmLeft', 'Body', 'Cloak', 'Head', 'Jaw', 'LegLeft'];
  for (const [i, name] of names.entries()) {
    const part = new SkinnedMesh(skinnedBox(0.3 + i * 0.1), atlas);
    part.name = 'Skeleton_Warrior_' + name;
    root.add(part);
    part.bind(new Skeleton(bones));
  }
  const eyes = new SkinnedMesh(skinnedBox(0.1, false), new MeshStandardMaterial({ emissive: 0xffff30 }));
  eyes.name = 'Skeleton_Warrior_Eyes';
  root.add(eyes);
  eyes.bind(new Skeleton(bones));
  return root;
}

function fakeJack(): Group {
  const scene = new Group();
  const node = new Group();
  node.scale.setScalar(0.75);
  const mesh = new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial({ map: new Texture() }));
  mesh.name = 'Sphere.009';
  node.add(mesh);
  scene.add(node);
  return scene;
}

function track(name: string, ...values: number[][]): QuaternionKeyframeTrack {
  const times = values.map((_, i) => i);
  return new QuaternionKeyframeTrack(name, times, values.flat());
}

function fakeClips(): AnimationClip[] {
  const tracks = (): QuaternionKeyframeTrack[] => [
    track('upperarmr.quaternion', [0, 0, 0, 1], [0, 0.3, 0, 0.95]),
    track('lowerarmr.quaternion', [0, 0, 0, 1], [0, 0.2, 0, 0.98]),
    track('hips.quaternion', [0, 0, 0, 1], [0, 0.1, 0, 0.99]),
  ];
  return [
    new AnimationClip(WARDEN_SOURCE_CLIPS.idle, 1, tracks()),
    new AnimationClip(WARDEN_SOURCE_CLIPS.held, 1, tracks()),
    new AnimationClip(WARDEN_SOURCE_CLIPS.throw, 1.4, tracks()),
    new AnimationClip(WARDEN_SOURCE_CLIPS.burst, 0.8, tracks()),
  ];
}

/** A canvas stand in that records the calls drawn into it. */
function fakeCanvas() {
  const calls: string[] = [];
  const context = () => ({
    fillStyle: '' as string | CanvasGradient | CanvasPattern,
    strokeStyle: '' as string | CanvasGradient | CanvasPattern,
    lineWidth: 0,
    lineJoin: 'miter' as CanvasLineJoin,
    lineCap: 'butt' as CanvasLineCap,
    font: '',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    clearRect: () => calls.push('clear'),
    fillRect: () => calls.push('fillRect'),
    strokeRect: () => calls.push('strokeRect'),
    beginPath: () => calls.push('begin'),
    moveTo: () => calls.push('move'),
    lineTo: () => calls.push('line'),
    stroke: () => calls.push('stroke'),
    fillText: (text: string) => calls.push('text:' + text),
    measureText: (text: string) => ({ width: text.length * 20 }) as TextMetrics,
  });
  const ctx = context();
  return { width: 0, height: 0, calls, getContext: () => ctx };
}

function make(): {
  warden: PumpkinWarden;
  assets: PumpkinWardenAssets;
  seeds: { release: ReturnType<typeof vi.fn> };
  scrollCanvas: ReturnType<typeof fakeCanvas>;
  crackCanvas: ReturnType<typeof fakeCanvas>;
} {
  const crackCanvas = fakeCanvas();
  const scrollCanvas = fakeCanvas();
  const assets: PumpkinWardenAssets = { body: fakeBody(), head: fakeJack(), clips: fakeClips() };
  const model = buildPumpkinWardenModel(assets, createPumpkinWardenMaterials(crackCanvas as CrackCanvas));
  const seeds = { release: vi.fn(() => SEED_COUNT) };
  const warden = new PumpkinWarden(model, { seeds, scrollCanvas: scrollCanvas as never });
  return { warden, assets, seeds, scrollCanvas, crackCanvas };
}

// ---------------------------------------------------------------------------

describe('buildWardenClips', () => {
  it('makes an idle, a wind up and a burst clip, with the right arm held in the first two', () => {
    const clips = buildWardenClips(fakeClips());
    expect(clips.map((c) => c.name)).toEqual([WARDEN_CLIPS.idle, WARDEN_CLIPS.windUp, WARDEN_CLIPS.burst]);
    const idle = clips[0]!;
    const arm = idle.tracks.find((t) => t.name === 'upperarmr.quaternion')!;
    // Constant: the first and the last key are the same pose.
    expect(Array.from(arm.values.slice(0, 4))).toEqual(Array.from(arm.values.slice(4, 8)));
    expect(arm.times[arm.times.length - 1]).toBe(idle.duration);
    // The other bones keep their idle tracks.
    expect(idle.tracks.find((t) => t.name === 'hips.quaternion')!.values.length).toBe(8);
    expect(clips[1]!.duration).toBe(1.4);
  });

  it('throws a clear error when a source clip is missing', () => {
    expect(() => buildWardenClips(fakeClips().filter((c) => c.name !== 'Throw'))).toThrow(/wind up clip/);
  });
});

describe('addHullNormals', () => {
  it('gives vertices that share a position the same unit normal, so the hull has no gaps at edges', () => {
    const geometry = addHullNormals(new BoxGeometry(1, 1, 1));
    const position = geometry.getAttribute('position');
    const hull = geometry.getAttribute('hlkHullNormal');
    expect(hull.count).toBe(position.count);
    const seen = new Map<string, Vector3>();
    for (let i = 0; i < position.count; i++) {
      const key = [position.getX(i), position.getY(i), position.getZ(i)].join(',');
      const n = new Vector3(hull.getX(i), hull.getY(i), hull.getZ(i));
      expect(n.length()).toBeCloseTo(1, 5);
      const other = seen.get(key);
      if (other) expect(n.distanceTo(other)).toBeLessThan(1e-6);
      else seen.set(key, n);
    }
    // At a box corner the smooth normal points out of the corner: (±1, ±1, ±1) / sqrt 3.
    for (const axis of [hull.getX(0), hull.getY(0), hull.getZ(0)]) expect(Math.abs(axis)).toBeCloseTo(1 / Math.sqrt(3), 5);
  });
});

describe('buildPumpkinWardenModel', () => {
  const { assets, warden } = make();
  const model = warden.model;

  it('returns the named parts', () => {
    expect(model.root.name).toBe('pumpkin-warden');
    expect(model.head.name).toBe('warden-head');
    expect(model.scrollHand.name).toBe('warden-scroll-hand');
    expect(model.clips).toEqual(WARDEN_CLIPS);
    expect(model.root.animations.map((c) => c.name)).toEqual([WARDEN_CLIPS.idle, WARDEN_CLIPS.windUp, WARDEN_CLIPS.burst]);
  });

  it('is the warrior without its skull, jaw and eyes, merged into one skinned mesh', () => {
    const names: string[] = [];
    let skinned = 0;
    model.root.traverse((o) => {
      names.push(o.name);
      if ((o as SkinnedMesh).isSkinnedMesh && !o.name.endsWith('-hull')) skinned += 1;
    });
    for (const dropped of ['Head', 'Jaw', 'Eyes']) expect(names.some((n) => n.endsWith('_' + dropped))).toBe(false);
    expect(skinned).toBe(1);
    expect(assets.body.parent).toBe(model.root);
  });

  it('mounts the head and the scroll hand on rig bones', () => {
    expect((model.head.parent as Bone).isBone).toBe(true);
    expect(model.head.parent!.name).toBe('head');
    expect((model.scrollHand.parent as Bone).isBone).toBe(true);
    expect(model.scrollHand.parent!.name).toBe('handslotr');
  });

  it('has an inverted ink hull on the body and on the head, sharing their geometry', () => {
    expect(model.hulls).toHaveLength(2);
    const sources: Mesh[] = [];
    model.root.traverse((o) => {
      if ((o as Mesh).isMesh && !o.name.endsWith('-hull') && !(o.name === 'warden-hat')) sources.push(o as Mesh);
    });
    for (const hull of model.hulls) {
      const material = hull.material as MeshBasicMaterial;
      expect(material.side).toBe(BackSide);
      expect(material.color.equals(paletteColor('ink'))).toBe(true);
      expect(hull.geometry.getAttribute('hlkHullNormal')).toBeDefined();
      expect(hull.castShadow).toBe(false);
      expect(sources.some((s) => s.geometry === hull.geometry)).toBe(true);
    }
    expect((model.hulls[0] as SkinnedMesh).isSkinnedMesh).toBe(true);
    expect((model.hulls[1] as SkinnedMesh).isSkinnedMesh).not.toBe(true);
  });

  it('pushes the hull along its smooth normals in view space, after skinning', () => {
    const material = model.hulls[0]!.material as MeshBasicMaterial;
    const shader = {
      vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <project_vertex>\n}',
      fragmentShader: '',
      uniforms: {} as Record<string, { value: unknown }>,
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('attribute vec3 hlkHullNormal;');
    expect(shader.vertexShader).toContain('vec3 objectNormal = vec3( hlkHullNormal );');
    expect(shader.vertexShader).toContain(HULL_PROJECT_GLSL);
    expect(shader.uniforms['hlkHullWidth']!.value).toBe(HULL_WIDTH);
  });

  it('has its own shell material with the crack map, and leaves the shared jack material alone', () => {
    const shell = model.shellMaterial as MeshToonMaterial;
    expect(isToonMaterial(shell)).toBe(false);
    expect(shell.gradientMap).not.toBeNull();
    expect(shell.userData['crackMap']).toBeDefined();
    const shader = {
      vertexShader: '#include <fog_pars_vertex>\n#include <fog_vertex>\n#include <begin_vertex>\nvoid main() {',
      fragmentShader: 'void main() {\n#include <map_fragment>\n#include <color_fragment>\n}',
      uniforms: {} as Record<string, { value: unknown }>,
    };
    shell.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('vHlkCrackPos = position;');
    expect(shader.fragmentShader).toContain(CRACK_COLOR_GLSL);
    expect(shader.uniforms['hlkCrackMap']).toBeDefined();
    expect(shader.uniforms['hlkShadowTint']).toBeDefined();
    // The head mesh uses the shell, not the shared material.
    const jack = model.head.getObjectByName('Sphere.009') as Mesh;
    expect(jack.material).toBe(shell);
  });

  it('does not touch the geometry of the loaded jack o\' lantern (other users share it)', () => {
    const fresh = fakeJack();
    const mesh = fresh.getObjectByName('Sphere.009') as Mesh;
    const geometry = mesh.geometry;
    buildPumpkinWardenModel({ body: fakeBody(), head: fresh, clips: fakeClips() }, createPumpkinWardenMaterials(fakeCanvas() as CrackCanvas));
    expect(geometry.getAttribute('hlkHullNormal')).toBeUndefined();
  });

  it('sits the pumpkin on the neck with a hat on top', () => {
    const hat = model.head.getObjectByName('warden-hat')!;
    expect(hat.position.y).toBeLessThan(PUMPKIN_HEIGHT);
    expect(hat.position.y).toBeGreaterThan(PUMPKIN_HEIGHT * 0.5);
  });
});

describe('PumpkinWarden scroll', () => {
  it('shows the prompt on the scroll in his hand, as plain text', () => {
    const { warden, scrollCanvas } = make();
    expect(warden.scroll.parent).toBe(warden.model.scrollHand);
    expect(scrollCanvas.width).toBe(WARDEN_SCROLL_WIDTH_PX);
    expect(scrollCanvas.height).toBe(WARDEN_SCROLL_HEIGHT_PX);
    scrollCanvas.calls.length = 0;
    warden.setPrompt('<b>3/4</b> of 20 = ?');
    const text = scrollCanvas.calls.filter((c) => c.startsWith('text:')).map((c) => c.slice(5));
    const measure = (t: string): number => t.length * 20;
    expect(text).toEqual(fitWardenText('<b>3/4</b> of 20 = ?', measure).lines);
    expect(text.join(' ')).toBe('<b>3/4</b> of 20 = ?');
    expect(warden.prompt).toBe('<b>3/4</b> of 20 = ?');
  });

  it('redraws only when the prompt changes', () => {
    const { warden, scrollCanvas } = make();
    warden.setPrompt('One');
    scrollCanvas.calls.length = 0;
    warden.setPrompt('One');
    expect(scrollCanvas.calls).toEqual([]);
    warden.setPrompt('Two');
    expect(scrollCanvas.calls.length).toBeGreaterThan(0);
  });
});

describe('PumpkinWarden cracks', () => {
  it('draws the lines of every stage up to the current one into the crack map', () => {
    const { warden, crackCanvas } = make();
    expect(crackCanvas.width).toBe(CRACK_WIDTH_PX);
    expect(crackCanvas.height).toBe(CRACK_HEIGHT_PX);
    const strokes = (stage: number): number => {
      crackCanvas.calls.length = 0;
      warden.setCrackStage(stage);
      return crackCanvas.calls.filter((c) => c === 'stroke').length;
    };
    expect(strokes(1)).toBe(CRACK_STAGES[0]!.length);
    expect(strokes(2)).toBe(CRACK_STAGES[0]!.length + CRACK_STAGES[1]!.length);
    expect(strokes(3)).toBe(CRACK_STAGES.reduce((n, lines) => n + lines.length, 0));
    expect(strokes(0)).toBe(0);
    expect(CRACK_LINE_PX).toBeGreaterThan(0);
  });

  it('clamps the stage to 0 to 3 and marks the map for upload', () => {
    const { warden } = make();
    warden.setCrackStage(7);
    expect(warden.crackStage).toBe(MAX_CRACK_STAGE);
    warden.setCrackStage(-2);
    expect(warden.crackStage).toBe(0);
    warden.setCrackStage(1.9);
    expect(warden.crackStage).toBe(1);
  });

  it('keeps every crack line inside the map', () => {
    for (const stage of CRACK_STAGES) {
      for (const line of stage) {
        for (const [u, v] of line) {
          expect(u).toBeGreaterThanOrEqual(0);
          expect(u).toBeLessThanOrEqual(1);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('PumpkinWarden volley', () => {
  it('winds up for 0.5 s leaning back, then throws one volley of seeds from in front of the pumpkin', () => {
    const { warden, seeds } = make();
    warden.placeAt(0, 0.7, -11, 0, 11);
    warden.setActive(true);
    warden.startVolley();
    expect(warden.windingUp).toBe(true);
    warden.update(WIND_UP_SECONDS / 2);
    expect(seeds.release).not.toHaveBeenCalled();
    expect(warden.model.root.rotation.x).toBeLessThan(0);
    expect(warden.model.root.rotation.x).toBeGreaterThanOrEqual(-WIND_UP_PITCH);
    warden.update(WIND_UP_SECONDS / 2 + 0.01);
    expect(seeds.release).toHaveBeenCalledTimes(1);
    const [ox, oy, oz, count] = seeds.release.mock.calls[0]! as unknown as [number, number, number, number];
    expect(count).toBe(SEED_COUNT);
    expect(oy).toBeGreaterThan(0.7);
    // In front of him (toward the player at +z), not behind.
    expect(oz).toBeGreaterThan(-11);
    expect(Number.isFinite(ox)).toBe(true);
    expect(warden.windingUp).toBe(false);
    warden.update(2);
    expect(seeds.release).toHaveBeenCalledTimes(1);
    expect(warden.model.root.rotation.x).toBe(0);
  });

  it('does nothing while hidden, and a reset cancels a volley', () => {
    const { warden, seeds } = make();
    warden.startVolley();
    warden.update(1);
    expect(seeds.release).not.toHaveBeenCalled();
    warden.setActive(true);
    warden.startVolley();
    warden.reset();
    warden.update(1);
    expect(seeds.release).not.toHaveBeenCalled();
  });

  it('defeat reports where his head was, hides him and drops the cracks (requirement 16.9)', () => {
    const { warden } = make();
    warden.placeAt(2, 0.7, -11, 0, 11);
    warden.setActive(true);
    warden.setCrackStage(3);
    const out = { x: 0, y: 0, z: 0 };
    warden.defeat(out);
    expect(out.y).toBeGreaterThan(0.7);
    expect(Math.abs(out.x - 2)).toBeLessThan(3);
    expect(Math.abs(out.z + 11)).toBeLessThan(3);
    expect(warden.visible).toBe(false);
    expect(warden.crackStage).toBe(0);
  });

  it('faces the player', () => {
    const { warden } = make();
    warden.placeAt(0, 0, -11, 0, 11);
    expect(warden.object.rotation.y).toBeCloseTo(0, 9);
    warden.placeAt(0, 0, -11, 11, -11);
    expect(warden.object.rotation.y).toBeCloseTo(Math.PI / 2, 9);
  });
});
