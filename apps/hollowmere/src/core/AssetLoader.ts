import type { Object3D } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getKitPath } from '../level/kitRegistry';

/** Minimal loader surface, so tests can inject a fake. */
export interface ModelLoader {
  loadAsync(url: string): Promise<GLTF>;
}

export interface AssetLoaderOptions {
  /** Loader used to fetch .glb files. Defaults to GLTFLoader with the meshopt decoder. */
  loader?: ModelLoader;
  /** Prefix for model URLs. Defaults to Vite's BASE_URL. */
  baseUrl?: string;
}

function createDefaultLoader(): ModelLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

/**
 * Loads compressed .glb models by kit key and caches them.
 * Concurrent requests for the same key share one network load.
 * Failed loads are not cached, so they can be retried.
 */
export class AssetLoader {
  private readonly loader: ModelLoader;
  private readonly baseUrl: string;
  private readonly cache = new Map<string, Promise<GLTF>>();

  constructor(options: AssetLoaderOptions = {}) {
    this.loader = options.loader ?? createDefaultLoader();
    this.baseUrl = options.baseUrl ?? import.meta.env.BASE_URL;
  }

  /** Loads (or returns the cached) GLTF for a kit key. Rejects for unknown keys. */
  load(key: string): Promise<GLTF> {
    const cached = this.cache.get(key);
    if (cached) return cached;

    let url: string;
    try {
      url = this.baseUrl + getKitPath(key);
    } catch (err) {
      return Promise.reject(err);
    }

    const promise = this.loader.loadAsync(url).catch((err: unknown) => {
      this.cache.delete(key);
      throw err;
    });
    this.cache.set(key, promise);
    return promise;
  }

  /** Loads several keys in parallel. */
  async preload(keys: readonly string[]): Promise<void> {
    await Promise.all(keys.map((key) => this.load(key)));
  }

  /** True if the key was requested and has not failed. */
  has(key: string): boolean {
    return this.cache.has(key);
  }

  /**
   * Returns an independent copy of the model scene. Skinned meshes are cloned
   * with their skeletons, so each copy can animate on its own.
   */
  async instantiate(key: string): Promise<Object3D> {
    const gltf = await this.load(key);
    return cloneSkinned(gltf.scene);
  }

  clear(): void {
    this.cache.clear();
  }
}
