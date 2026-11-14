import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { KIT_REGISTRY, getKitPath, isKitKey, listKitKeys } from './kitRegistry';

const assetsDir = fileURLToPath(new URL('../../../../assets', import.meta.url));

/** True if any .glb exists under the given folder. */
function hasGlb(dir: string): boolean {
  if (!existsSync(dir)) return false;
  return readdirSync(dir, { withFileTypes: true }).some((entry) =>
    entry.isDirectory() ? hasGlb(path.join(dir, entry.name)) : entry.name.toLowerCase().endsWith('.glb'),
  );
}

describe('kitRegistry', () => {
  it('maps a known key to its model path', () => {
    expect(getKitPath('pumpkin')).toBe(KIT_REGISTRY.pumpkin.path);
  });

  it('throws for an unknown key', () => {
    expect(() => getKitPath('does_not_exist')).toThrow(/Unknown kit key/);
  });

  it('rejects inherited object property names', () => {
    expect(isKitKey('toString')).toBe(false);
    expect(isKitKey('__proto__')).toBe(false);
  });

  it('only points at compressed .glb files under models/', () => {
    for (const key of listKitKeys()) {
      expect(getKitPath(key)).toMatch(/^models\/.+\.glb$/);
    }
  });

  it('has unique paths', () => {
    const paths = listKitKeys().map(getKitPath);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('points at model files that exist in assets/', (ctx) => {
    if (!hasGlb(path.join(assetsDir, 'models'))) {
      ctx.skip(
        'assets/models is empty. Unzip the packs into asset-packs/ and run "npm run assets:optimize" to enable this check.',
      );
    }
    const missing = listKitKeys()
      .map((key) => ({ key, file: path.join(assetsDir, getKitPath(key)) }))
      .filter(({ file }) => !existsSync(file))
      .map(({ key, file }) => `${key}: ${file}`);
    expect(missing).toEqual([]);
  });

  it('accepts exactly the registered keys', () => {
    const known = new Set<string>(listKitKeys());
    fc.assert(
      fc.property(fc.string(), (key) => isKitKey(key) === known.has(key)),
    );
  });
});
