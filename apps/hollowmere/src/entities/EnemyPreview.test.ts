import { afterEach, describe, expect, it } from 'vitest';
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  type Material,
  type MeshToonMaterial,
  type Object3D,
} from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetLoader, type ModelLoader } from '../core/AssetLoader';
import { getKitPath } from '../level/kitRegistry';
import { disposeToonMaterials, isToonMaterial } from '../render/toonMaterials';
import { ENEMY_EYE_GLOW, EnemyPreview, SKELETON_PREVIEW, findIdleClip } from './EnemyPreview';

afterEach(() => {
  disposeToonMaterials();
});

/** A small rigged character: a hips bone, a skinned textured body and glowing eyes, like the KayKit skeleton. */
function fakeCharacter(): Group {
  const root = new Group();
  const hips = new Bone();
  hips.name = 'hips';
  hips.position.y = 0.4;
  const geometry = new BoxGeometry(0.5, 1.5, 0.3);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Array(count).fill([1, 0, 0, 0]).flat(), 4));
  const map = new Texture();
  map.name = 'skeleton_texture';
  const body = new SkinnedMesh(geometry, new MeshStandardMaterial({ map }));
  body.name = 'Body';
  body.add(hips);
  body.bind(new Skeleton([hips]));
  const eyes = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshStandardMaterial({ emissive: 0xffff30 }));
  eyes.name = 'Eyes';
  root.add(body, eyes);
  return root;
}

/** Idle sways the hips around Y; Hit is a decoy. */
function fakeClips(): AnimationClip[] {
  const s = Math.sin(0.25);
  const c = Math.cos(0.25);
  const sway = new QuaternionKeyframeTrack('hips.quaternion', [0, 1, 2], [0, 0, 0, 1, 0, s, 0, c, 0, 0, 0, 1]);
  return [new AnimationClip('Hit_A', 1, []), new AnimationClip('Idle_A', 2, [sway]), new AnimationClip('Idle_B', 2, [])];
}

function toonMaterialsOf(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.isMesh) out.push(...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]));
  });
  return out;
}

describe('findIdleClip', () => {
  it('picks the named clip, else any idle clip', () => {
    const clips = fakeClips();
    expect(findIdleClip(clips, 'Idle_A').name).toBe('Idle_A');
    expect(findIdleClip(clips, 'Idle_B').name).toBe('Idle_B');
    expect(findIdleClip(clips, 'Missing').name).toBe('Idle_A');
  });

  it('throws when no idle clip exists', () => {
    expect(() => findIdleClip([new AnimationClip('Hit_A', 1, [])], 'Idle_A')).toThrow(/No idle clip/);
  });
});

describe('EnemyPreview', () => {
  /** **Validates: Requirements 2, 5** (every mesh uses the shared toon material; skinning keeps working) */
  it('converts every material to the shared toon material and keeps the skinned mesh', () => {
    const preview = new EnemyPreview(fakeCharacter(), fakeClips());
    const materials = toonMaterialsOf(preview);
    expect(materials).toHaveLength(2);
    for (const material of materials) expect(isToonMaterial(material)).toBe(true);
    const body = preview.getObjectByName('Body') as SkinnedMesh;
    expect(body.isSkinnedMesh).toBe(true);
    expect(body.skeleton.bones).toHaveLength(1);
    // The skeleton atlas goes through its palette remap table.
    expect((body.material as MeshToonMaterial).userData['atlasRemap']).toBe('skeleton');
    // Character materials: lantern light keeps the bones bone colored and draws only a rim.
    for (const material of materials) expect((material as MeshToonMaterial).userData['character']).toBe(true);
    expect(body.castShadow).toBe(true);
  });

  it('makes the eyes glow above the bloom threshold', () => {
    const preview = new EnemyPreview(fakeCharacter(), fakeClips());
    const eyes = preview.getObjectByName('Eyes') as Mesh;
    expect((eyes.material as MeshToonMaterial).emissiveIntensity).toBe(ENEMY_EYE_GLOW);
    expect(ENEMY_EYE_GLOW).toBeGreaterThan(1);
  });

  /** **Validates: Requirements 5** (the skeleton plays its idle animation) */
  it('plays the idle clip and animates the rig on update', () => {
    const preview = new EnemyPreview(fakeCharacter(), fakeClips());
    expect(preview.idle.getClip().name).toBe(SKELETON_PREVIEW.idleClip);
    expect(preview.idle.isRunning()).toBe(true);
    const hips = preview.getObjectByName('hips')!;
    const before = hips.quaternion.y;
    preview.update(1);
    expect(preview.mixer.time).toBeCloseTo(1);
    expect(hips.quaternion.y).not.toBeCloseTo(before);
  });

  it('stands at the preview spot, in the street in front of the spawn', () => {
    const preview = new EnemyPreview(fakeCharacter(), fakeClips());
    expect(preview.position.toArray()).toEqual([...SKELETON_PREVIEW.pos]);
    expect(preview.rotation.y).toBeCloseTo(SKELETON_PREVIEW.rotY);
    const body = preview.getObjectByName('Body') as SkinnedMesh;
    expect(body.boundingSphere).not.toBeNull();
    expect(body.boundingSphere!.radius).toBeGreaterThan(0.5);
  });

  it('loads the character and its clips through the asset loader', async () => {
    const urls: string[] = [];
    const loader: ModelLoader = {
      loadAsync(url) {
        urls.push(url);
        const isClips = url.endsWith(getKitPath(SKELETON_PREVIEW.clips));
        return Promise.resolve({ scene: isClips ? new Group() : fakeCharacter(), animations: isClips ? fakeClips() : [] } as unknown as GLTF);
      },
    };
    const preview = await EnemyPreview.load(new AssetLoader({ loader, baseUrl: '/' }));
    expect(urls.sort()).toEqual(['/' + getKitPath(SKELETON_PREVIEW.clips), '/' + getKitPath(SKELETON_PREVIEW.kit)].sort());
    expect(preview.idle.getClip().name).toBe('Idle_A');
    for (const material of toonMaterialsOf(preview)) expect(isToonMaterial(material)).toBe(true);
  });
});
