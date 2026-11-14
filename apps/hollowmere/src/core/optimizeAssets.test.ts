import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { outputPathFor, parseArgs } from '../../scripts/optimize-assets.mjs';

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));

describe('parseArgs', () => {
  it('uses the default folders and texture size with no arguments', () => {
    const args = parseArgs([]);
    expect(args.in).toBe(path.resolve(repoRoot, 'asset-packs'));
    expect(args.out).toBe(path.resolve(repoRoot, 'assets/models'));
    expect(args.textureSize).toBe(1024);
  });

  it('reads --in, --out and --texture-size', () => {
    const args = parseArgs(['--in', 'packs', '--out', 'out/models', '--texture-size', '512']);
    expect(args.in).toBe(path.resolve('packs'));
    expect(args.out).toBe(path.resolve('out/models'));
    expect(args.textureSize).toBe(512);
  });

  it('accepts the arguments in any order', () => {
    const args = parseArgs(['--texture-size', '256', '--in', 'a']);
    expect(args.textureSize).toBe(256);
    expect(args.in).toBe(path.resolve('a'));
  });

  it('throws for an unknown argument', () => {
    expect(() => parseArgs(['--bogus', 'x'])).toThrow(/Unknown argument: --bogus/);
  });

  it('throws when a value is missing', () => {
    expect(() => parseArgs(['--in'])).toThrow(/Missing value for --in/);
  });

  it.each(['abc', '1.5', '8', '0', '-512', ''])('rejects invalid --texture-size "%s"', (value) => {
    expect(() => parseArgs(['--texture-size', value])).toThrow(/Invalid --texture-size/);
  });

  it('accepts any integer texture size of 16 or more', () => {
    fc.assert(
      fc.property(fc.integer({ min: 16, max: 8192 }), (size) => {
        expect(parseArgs(['--texture-size', String(size)]).textureSize).toBe(size);
      }),
    );
  });
});

describe('outputPathFor', () => {
  const inDir = path.resolve('packs');
  const outDir = path.resolve('assets/models');

  it('turns a .gltf into a .glb and keeps the folder layout', () => {
    const file = path.join(inDir, 'kaykit-city', 'building_A.gltf');
    expect(outputPathFor(file, inDir, outDir)).toBe(path.join(outDir, 'kaykit-city', 'building_A.glb'));
  });

  it('keeps the .glb extension for .glb inputs', () => {
    const file = path.join(inDir, 'kenney-graveyard', 'coffin.glb');
    expect(outputPathFor(file, inDir, outDir)).toBe(path.join(outDir, 'kenney-graveyard', 'coffin.glb'));
  });

  it('handles upper case extensions', () => {
    const file = path.join(inDir, 'pack', 'Model.GLTF');
    expect(outputPathFor(file, inDir, outDir)).toBe(path.join(outDir, 'pack', 'Model.glb'));
  });

  it('keeps deeply nested folders', () => {
    const file = path.join(inDir, 'a', 'b', 'c', 'm.gltf');
    expect(outputPathFor(file, inDir, outDir)).toBe(path.join(outDir, 'a', 'b', 'c', 'm.glb'));
  });

  it('only replaces the final extension', () => {
    const file = path.join(inDir, 'pack', 'a.gltf.old.gltf');
    expect(outputPathFor(file, inDir, outDir)).toBe(path.join(outDir, 'pack', 'a.gltf.old.glb'));
  });

  it('always lands inside the output folder with a .glb extension', () => {
    const segment = fc.stringMatching(/^[a-z0-9_-]{1,12}$/);
    fc.assert(
      fc.property(
        fc.array(segment, { minLength: 0, maxLength: 4 }),
        segment,
        fc.constantFrom('gltf', 'glb', 'GLTF', 'GLB'),
        (dirs, name, ext) => {
          const file = path.join(inDir, ...dirs, `${name}.${ext}`);
          const result = outputPathFor(file, inDir, outDir);
          expect(path.relative(outDir, result).startsWith('..')).toBe(false);
          expect(result.endsWith('.glb')).toBe(true);
          expect(path.relative(outDir, result)).toBe(path.join(...dirs, `${name}.glb`));
        },
      ),
    );
  });
});
