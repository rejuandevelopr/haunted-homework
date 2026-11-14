import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { KIT_REGISTRY, getKitPath, isKitKey, listKitKeys } from './kitRegistry';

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

  it('accepts exactly the registered keys', () => {
    const known = new Set<string>(listKitKeys());
    fc.assert(
      fc.property(fc.string(), (key) => isKitKey(key) === known.has(key)),
    );
  });
});
