import { afterEach, describe, expect, it } from 'vitest';
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  type BufferGeometry,
  type Material,
  type MeshToonMaterial,
} from 'three';
import { disposeToonMaterials, isToonMaterial } from '../render/toonMaterials';
import { ENEMY_EYE_GLOW, findClip, fitSkinnedBounds, mergeSkinnedParts, prepareCharacter } from './characterModel';

afterEach(() => {
  disposeToonMaterials();
});

/** A box with the skin attributes of a rigged part, all vertices on bone 0. */
function skinnedBox(width: number, withUv = true): BufferGeometry {
  const geometry = new BoxGeometry(width, 1, 0.3);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Array(count).fill([1, 0, 0, 0]).flat(), 4));
  if (!withUv) geometry.deleteAttribute('uv');
  return geometry;
}

interface Parts {
  root: Group;
  hips: Bone;
  atlas: MeshStandardMaterial;
}

/** Three parts of the atlas material and a glowing eye part without uv, all on one rig, like the KayKit skeleton. */
function fakeCharacter(): Parts {
  const root = new Group();
  const hips = new Bone();
  hips.name = 'hips';
  root.add(hips);
  const map = new Texture();
  map.name = 'skeleton_texture';
  const atlas = new MeshStandardMaterial({ map });
  const glow = new MeshStandardMaterial({ emissive: 0xffff30 });
  const names = ['Arm', 'Body', 'Head'] as const;
  for (const [i, name] of names.entries()) {
    const part = new SkinnedMesh(skinnedBox(0.3 + i * 0.1), atlas);
    part.name = name;
    root.add(part);
    part.bind(new Skeleton([hips]));
  }
  const eyes = new SkinnedMesh(skinnedBox(0.1, false), glow);
  eyes.name = 'Eyes';
  root.add(eyes);
  eyes.bind(new Skeleton([hips]));
  return { root, hips, atlas };
}

function skinnedMeshes(root: Group): SkinnedMesh[] {
  const out: SkinnedMesh[] = [];
  root.traverse((object) => {
    if ((object as SkinnedMesh).isSkinnedMesh === true) out.push(object as SkinnedMesh);
  });
  return out;
}

describe('findClip', () => {
  const clips = [new AnimationClip('Hit_A', 1, []), new AnimationClip('Walking_A', 1, []), new AnimationClip('Walking_B', 1, [])];

  it('picks the named clip, else the first clip that matches the pattern', () => {
    expect(findClip(clips, 'Walking_B', /walk/i).name).toBe('Walking_B');
    expect(findClip(clips, 'Missing', /walk/i).name).toBe('Walking_A');
  });

  it('throws with the clip kind and the names it found', () => {
    expect(() => findClip(clips, 'Death_A', /death/i, 'collapse clip')).toThrow(/No collapse clip \("Death_A"\) among: Hit_A, Walking_A/);
  });
});

describe('prepareCharacter', () => {
  it('converts every material to the toon material with the character rim and makes the eyes glow', () => {
    const { root } = fakeCharacter();
    prepareCharacter(root, 'skeleton');
    const parts = skinnedMeshes(root);
    for (const part of parts) {
      expect(isToonMaterial(part.material as Material)).toBe(true);
      expect((part.material as MeshToonMaterial).userData['character']).toBe(true);
      expect(part.castShadow).toBe(true);
      expect(part.receiveShadow).toBe(true);
    }
    const eyes = root.getObjectByName('Eyes') as Mesh;
    expect((eyes.material as MeshToonMaterial).emissiveIntensity).toBe(ENEMY_EYE_GLOW);
  });
});

describe('mergeSkinnedParts', () => {
  it('merges the parts that share a rig and a material into one skinned mesh and keeps the eyes apart', () => {
    const { root, hips } = fakeCharacter();
    prepareCharacter(root, 'skeleton');
    const before = skinnedMeshes(root);
    const vertices = before.slice(0, 3).reduce((sum, part) => sum + part.geometry.getAttribute('position').count, 0);

    expect(mergeSkinnedParts(root)).toBe(2);
    const after = skinnedMeshes(root);
    expect(after).toHaveLength(2);
    const body = after.find((part) => part.name !== 'Eyes')!;
    expect(body.geometry.getAttribute('position').count).toBe(vertices);
    expect(body.geometry.getAttribute('skinIndex').count).toBe(vertices);
    expect(body.material).toBe(before[0]!.material);
    expect(body.skeleton.bones).toEqual([hips]);
    expect(body.castShadow).toBe(true);
    // The eyes keep their own glowing material.
    expect(root.getObjectByName('Eyes')).toBe(before[3]);
    expect(body.material).not.toBe(before[3]!.material);
  });

  /** Two parts of one material and one bone pair; the second part's inverse bind matrices are `second`. */
  function twoPartCharacter(second: Matrix4[]): { root: Group; first: SkinnedMesh; other: SkinnedMesh } {
    const root = new Group();
    const hips = new Bone();
    const spine = new Bone();
    root.add(hips, spine);
    const material = new MeshStandardMaterial({ emissive: 0xffff30 });
    const first = new SkinnedMesh(skinnedBox(0.3), material);
    first.name = 'First';
    root.add(first);
    first.bind(new Skeleton([hips, spine]));
    const other = new SkinnedMesh(skinnedBox(0.5), material);
    other.name = 'Other';
    root.add(other);
    other.bind(new Skeleton([hips, spine]));
    // `bind` works the inverse bind matrices out from the bones, so set the folded ones afterwards.
    for (const [i, matrix] of second.entries()) other.skeleton.boneInverses[i]!.copy(matrix);
    prepareCharacter(root, 'skeleton');
    return { root, first, other };
  }

  it('merges parts whose bind matrices differ by one scale and shift, moving their vertices into the first rig space', () => {
    // The quantized KayKit parts: each part folds its own range into its inverse bind matrices.
    const shift = new Matrix4().makeScale(2, 2, 2).setPosition(1, 0, 0);
    const { root, first, other } = twoPartCharacter([shift.clone(), shift.clone()]);
    const firstCount = first.geometry.getAttribute('position').count;
    const sourceX = other.geometry.getAttribute('position').getX(0);
    const sourceNormalY = other.geometry.getAttribute('normal').getY(0);

    expect(mergeSkinnedParts(root)).toBe(1);
    const merged = skinnedMeshes(root);
    expect(merged).toHaveLength(1);
    const positions = merged[0]!.geometry.getAttribute('position');
    expect(positions.count).toBe(firstCount + other.geometry.getAttribute('position').count);
    // The first part is unchanged; the second is scaled by 2 and moved by 1 along x.
    expect(positions.getX(firstCount)).toBeCloseTo(2 * sourceX + 1);
    // A pure scale leaves the unit normals alone.
    expect(merged[0]!.geometry.getAttribute('normal').getY(firstCount)).toBeCloseTo(sourceNormalY);
    // The merged skeleton is the first part's.
    expect(merged[0]!.skeleton.bones).toHaveLength(2);
    // Every index points at a vertex of the merged buffer.
    const index = merged[0]!.geometry.index!;
    for (let i = 0; i < index.count; i++) expect(index.getX(i)).toBeLessThan(positions.count);
  });

  it('keeps parts apart whose bones need different transforms', () => {
    const a = new Matrix4().makeScale(2, 2, 2).setPosition(1, 0, 0);
    const b = new Matrix4().makeScale(3, 3, 3);
    const { root } = twoPartCharacter([a, b]);
    expect(mergeSkinnedParts(root)).toBe(2);
    expect(skinnedMeshes(root)).toHaveLength(2);
  });

  it('leaves parts alone that use another rig', () => {
    const { root, atlas } = fakeCharacter();
    const other = new Bone();
    other.name = 'other';
    root.add(other);
    const stray = new SkinnedMesh(skinnedBox(0.2), atlas);
    stray.name = 'Stray';
    root.add(stray);
    stray.bind(new Skeleton([other]));
    prepareCharacter(root, 'skeleton');

    expect(mergeSkinnedParts(root)).toBe(3);
    expect(root.getObjectByName('Stray')).toBe(stray);
    expect(skinnedMeshes(root)).toHaveLength(3);
  });

  it('does nothing for a character whose parts all differ', () => {
    const root = new Group();
    const hips = new Bone();
    root.add(hips);
    for (const name of ['A', 'B']) {
      // One glows, the other does not: two different toon materials.
      const part = new SkinnedMesh(skinnedBox(0.3), new MeshStandardMaterial(name === 'A' ? { emissive: 0xffff30 } : {}));
      part.name = name;
      root.add(part);
      part.bind(new Skeleton([hips]));
    }
    prepareCharacter(root, 'skeleton');
    expect(mergeSkinnedParts(root)).toBe(2);
    expect(skinnedMeshes(root).map((part) => part.name).sort()).toEqual(['A', 'B']);
  });
});

describe('fitSkinnedBounds', () => {
  it('gives every skinned mesh a padded culling sphere', () => {
    const { root } = fakeCharacter();
    root.updateMatrixWorld(true);
    fitSkinnedBounds(root);
    for (const part of skinnedMeshes(root)) {
      expect(part.boundingSphere).not.toBeNull();
      expect(part.boundingSphere!.radius).toBeGreaterThan(0.5);
    }
  });
});
