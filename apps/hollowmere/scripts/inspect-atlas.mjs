#!/usr/bin/env node
/**
 * Dev helper: lists, for kits in the registry, the meshes, their materials and the
 * atlas colors their vertices sample (color x vertex count). Use it to write the
 * remap tables in src/render/atlasRemap.ts when a kit is added.
 * Pass --boxes to print, per atlas color, the model space box of the vertices
 * sampling it (to tell beams from plaster). Set GEOM=1 to also print each mesh's distinct vertex coordinates (to find
 * openings such as windows in model space).
 *
 * Usage (from /apps/hollowmere, after `npm run assets:optimize`):
 *   node scripts/inspect-atlas.mjs [kitKey | models/.../file.glb ...]
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readRegistryEntries } from './measure-kits.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const assetsDir = path.resolve(appRoot, '../../assets');
const showBoxes = process.argv.includes('--boxes');
const only = process.argv.slice(2).filter((a) => a !== '--boxes');

const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const registry = readRegistryEntries(await readFile(path.join(appRoot, 'src/level/kitRegistry.ts'), 'utf8'));
// Arguments ending in .glb are model paths relative to /assets (to inspect a model before registering it).
const files = only.filter((a) => a.endsWith('.glb')).map((file) => ({ key: file, file }));
const keys = only.filter((a) => !a.endsWith('.glb'));
const entries = [...registry.filter(({ key }) => (only.length ? keys.includes(key) : true)), ...files];
const images = new Map();

for (const { key, file } of entries) {
  const doc = await io.read(path.join(assetsDir, file));
  console.log(`\n== ${key}`);
  for (const mesh of doc.getRoot().listMeshes()) {
    // Quantized models keep positions normalized and put the real size in the node transform.
    const m = doc.getRoot().listNodes().find((n) => n.getMesh() === mesh)?.getWorldMatrix();
    const toModel = (v) => (m ? [0, 1, 2].map((a) => m[a] * v[0] + m[4 + a] * v[1] + m[8 + a] * v[2] + m[12 + a]) : v);
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const tex = mat?.getBaseColorTexture();
      const base = mat?.getBaseColorFactor().map((v) => v.toFixed(2)).join(',');
      const emissive = mat?.getEmissiveFactor().map((v) => v.toFixed(2)).join(',');
      let colors = '';
      if (tex) {
        let img = images.get(tex);
        if (!img) {
          const { data, info } = await sharp(Buffer.from(tex.getImage())).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
          img = { data, w: info.width, h: info.height };
          images.set(tex, img);
        }
        const uv = prim.getAttribute('TEXCOORD_0');
        const counts = new Map();
        // --boxes: model space box of the vertices that sample each color (to tell beams from plaster).
        const boxes = new Map();
        const el = [];
        const p = [];
        const pos = prim.getAttribute('POSITION');
        for (let i = 0; i < uv.getCount(); i += 1) {
          uv.getElement(i, el);
          const x = Math.min(img.w - 1, Math.max(0, Math.floor((el[0] - Math.floor(el[0])) * img.w)));
          const y = Math.min(img.h - 1, Math.max(0, Math.floor((el[1] - Math.floor(el[1])) * img.h)));
          const o = (y * img.w + x) * 4;
          const c = hex(img.data[o], img.data[o + 1], img.data[o + 2]);
          counts.set(c, (counts.get(c) ?? 0) + 1);
          pos.getElement(i, p);
          const box = boxes.get(c) ?? { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
          toModel(p).forEach((v, a) => {
            box.min[a] = Math.min(box.min[a], v);
            box.max[a] = Math.max(box.max[a], v);
          });
          boxes.set(c, box);
        }
        colors = [...counts].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}x${n}`).join(' ');
        if (showBoxes) {
          const r = (v) => (Math.round(v * 100) / 100).toFixed(2);
          for (const [c, { min, max }] of boxes) console.log(`    ${c} min ${min.map(r).join(',')} max ${max.map(r).join(',')}`);
        }
      }
      if (process.env.GEOM) {
        const pos = prim.getAttribute('POSITION');
        const axes = [new Set(), new Set(), new Set()];
        const p = [];
        for (let i = 0; i < pos.getCount(); i += 1) {
          pos.getElement(i, p);
          p.forEach((v, a) => axes[a].add(Math.round(v * 1000) / 1000));
        }
        axes.forEach((set, a) => console.log(`    ${'xyz'[a]}: ${[...set].sort((m, n) => m - n).join(' ')}`));
      }
      console.log(`  ${mesh.getName()} | mat ${mat?.getName()} base ${base} emis ${emissive} tex ${tex ? tex.getName() || tex.getURI() || 'yes' : '-'} | ${colors}`);
    }
  }
}
