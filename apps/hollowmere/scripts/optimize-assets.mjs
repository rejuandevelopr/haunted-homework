#!/usr/bin/env node
/**
 * Converts pack models (.gltf + .bin + textures, or .glb) into compressed
 * single-file .glb under /assets/models, keeping the relative folder layout.
 *
 * Usage (from /apps/hollowmere):
 *   npm run assets:optimize
 *   node scripts/optimize-assets.mjs [--in <dir>] [--out <dir>] [--texture-size <px>]
 *
 * Defaults:
 *   --in            <repo>/asset-packs  (unzipped packs, not committed)
 *   --out           <repo>/assets/models
 *   --texture-size  1024
 *
 * Compression: meshopt geometry (loaded in game via MeshoptDecoder),
 * WebP textures (EXT_texture_webp), dedup and prune.
 */
import { mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
// Repo root holds the shared asset-packs/ and assets/ folders (two levels above apps/hollowmere).
const repoRoot = path.resolve(appRoot, '../..');

/** Parses `--key value` pairs. */
export function parseArgs(argv) {
  const args = {
    in: path.resolve(repoRoot, 'asset-packs'),
    out: path.resolve(repoRoot, 'assets/models'),
    textureSize: 1024,
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (value === undefined) throw new Error(`Missing value for ${key}`);
    if (key === '--in') args.in = path.resolve(value);
    else if (key === '--out') args.out = path.resolve(value);
    else if (key === '--texture-size') {
      args.textureSize = Number(value);
      if (!Number.isInteger(args.textureSize) || args.textureSize < 16) {
        throw new Error(`Invalid --texture-size: ${value}`);
      }
    } else throw new Error(`Unknown argument: ${key}`);
  }
  return args;
}

/** Maps a source model path to its output .glb path. */
export function outputPathFor(file, inDir, outDir) {
  const rel = path.relative(inDir, file);
  return path.join(outDir, rel.replace(/\.(gltf|glb)$/i, '.glb'));
}

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(gltf|glb)$/i.test(entry.name)) yield full;
  }
}

async function createIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    });
}

export async function optimizeAll({ in: inDir, out: outDir, textureSize }) {
  try {
    await stat(inDir);
  } catch {
    throw new Error(`Input folder not found: ${inDir}. Unzip the packs there first.`);
  }
  const io = await createIO();
  let count = 0;
  let bytesIn = 0;
  let bytesOut = 0;

  for await (const file of walk(inDir)) {
    const target = outputPathFor(file, inDir, outDir);
    const document = await io.read(file);
    await document.transform(
      dedup(),
      prune(),
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [textureSize, textureSize],
      }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    );
    await mkdir(path.dirname(target), { recursive: true });
    await io.write(target, document);

    const inSize = (await stat(file)).size;
    const outSize = (await stat(target)).size;
    bytesIn += inSize;
    bytesOut += outSize;
    count += 1;
    console.log(`${path.relative(inDir, file)} -> ${path.relative(outDir, target)} (${inSize} -> ${outSize} bytes)`);
  }

  console.log(`Done: ${count} model(s), ${bytesIn} -> ${bytesOut} bytes (gltf json only counted for .gltf inputs).`);
  return count;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const count = await optimizeAll(parseArgs(process.argv.slice(2)));
    if (count === 0) console.warn('No .gltf or .glb files found.');
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
