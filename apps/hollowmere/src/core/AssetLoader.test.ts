import { describe, expect, it } from 'vitest';
import { Group, Mesh, BoxGeometry } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AssetLoader, type ModelLoader } from './AssetLoader';
import { getKitPath } from '../level/kitRegistry';

function fakeGltf(): GLTF {
  const scene = new Group();
  scene.add(new Mesh(new BoxGeometry()));
  // The loader only reads `scene`; the other GLTF fields are irrelevant here.
  return { scene } as unknown as GLTF;
}

function fakeLoader(failTimes = 0) {
  const urls: string[] = [];
  let failures = failTimes;
  const loader: ModelLoader = {
    loadAsync(url) {
      urls.push(url);
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(new Error('network'));
      }
      return Promise.resolve(fakeGltf());
    },
  };
  return { loader, urls };
}

describe('AssetLoader', () => {
  it('loads from baseUrl plus the registry path', async () => {
    const { loader, urls } = fakeLoader();
    await new AssetLoader({ loader, baseUrl: '/' }).load('pumpkin');
    expect(urls).toEqual(['/' + getKitPath('pumpkin')]);
  });

  it('caches by key and shares concurrent loads', async () => {
    const { loader, urls } = fakeLoader();
    const assets = new AssetLoader({ loader, baseUrl: '/' });
    const [a, b] = await Promise.all([assets.load('pumpkin'), assets.load('pumpkin')]);
    const c = await assets.load('pumpkin');
    expect(a).toBe(b);
    expect(c).toBe(a);
    expect(urls).toHaveLength(1);
    expect(assets.has('pumpkin')).toBe(true);
  });

  it('rejects unknown keys without calling the loader', async () => {
    const { loader, urls } = fakeLoader();
    const assets = new AssetLoader({ loader, baseUrl: '/' });
    await expect(assets.load('nope')).rejects.toThrow(/Unknown kit key/);
    expect(urls).toHaveLength(0);
  });

  it('does not cache failures, so a retry can succeed', async () => {
    const { loader, urls } = fakeLoader(1);
    const assets = new AssetLoader({ loader, baseUrl: '/' });
    await expect(assets.load('lantern')).rejects.toThrow('network');
    expect(assets.has('lantern')).toBe(false);
    await expect(assets.load('lantern')).resolves.toBeDefined();
    expect(urls).toHaveLength(2);
  });

  it('preloads several keys', async () => {
    const { loader, urls } = fakeLoader();
    const assets = new AssetLoader({ loader, baseUrl: '/' });
    await assets.preload(['pumpkin', 'lantern']);
    expect(urls).toHaveLength(2);
  });

  it('instantiate returns independent copies of the cached scene', async () => {
    const { loader, urls } = fakeLoader();
    const assets = new AssetLoader({ loader, baseUrl: '/' });
    const a = await assets.instantiate('pumpkin');
    const b = await assets.instantiate('pumpkin');
    expect(a).not.toBe(b);
    expect(a.children).toHaveLength(1);
    expect(urls).toHaveLength(1);
  });

  it('clear empties the cache', async () => {
    const { loader, urls } = fakeLoader();
    const assets = new AssetLoader({ loader, baseUrl: '/' });
    await assets.load('pumpkin');
    assets.clear();
    await assets.load('pumpkin');
    expect(urls).toHaveLength(2);
  });
});
