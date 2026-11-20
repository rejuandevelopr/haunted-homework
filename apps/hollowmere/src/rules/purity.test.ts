// Structure test: src/rules stays pure (design "Dependency rules", requirements 1.1 and 21.5).
// Rule modules import no rendering, physics or audio library and touch no DOM global,
// so Vitest runs them in the node environment.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RULES_DIR = path.dirname(fileURLToPath(import.meta.url));
const THIS_FILE = fileURLToPath(import.meta.url);

interface RuleFile {
  readonly relPath: string;
  readonly code: string;
}

/** Removes block and line comments, so a doc comment may mention a word that the code must not use. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

function listRuleFiles(dir: string, out: RuleFile[] = []): RuleFile[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listRuleFiles(full, out);
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name) && path.resolve(full) !== path.resolve(THIS_FILE)) {
      out.push({
        relPath: path.relative(RULES_DIR, full).split(path.sep).join('/'),
        code: stripComments(readFileSync(full, 'utf8')),
      });
    }
  }
  return out;
}

const quote = '[\'"`]';
const FORBIDDEN_MODULES = new RegExp(
  `(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)${quote}(?:three|three-mesh-bvh|postprocessing|howler)(?:/[^'"\`]*)?${quote}`,
);
const FORBIDDEN_GLOBALS = /\b(?:document|window)\b/;

describe('rules purity', () => {
  it('scans the rule modules', () => {
    expect(listRuleFiles(RULES_DIR).length).toBeGreaterThan(0);
  });

  it('matcher detects forbidden modules and globals', () => {
    const modules = [
      `import * as THREE from 'three';`,
      `import { Vector3 } from "three/src/math/Vector3.js";`,
      `import { MeshBVH } from 'three-mesh-bvh';`,
      `import { EffectComposer } from 'postprocessing';`,
      `import { Howl } from 'howler';`,
      `const t = await import('three');`,
      `import {\n  Howl,\n} from\n  'howler';`,
    ];
    for (const sample of modules) expect(FORBIDDEN_MODULES.test(sample), sample).toBe(true);

    const globals = [`document.body`, `window.addEventListener('x', f)`, `typeof window`, `const d = document;`];
    for (const sample of globals) expect(FORBIDDEN_GLOBALS.test(sample), sample).toBe(true);
  });

  it('matcher ignores allowed code, comments and similar names', () => {
    const modules = [`import { createSession } from '@hlk/kit';`, `import x from './threeish';`, `const label = 'three';`];
    for (const sample of modules) expect(FORBIDDEN_MODULES.test(stripComments(sample)), sample).toBe(false);

    const globals = [
      `// uses window.location in the app`,
      `/* the document is not touched here */`,
      `const windowSize = 3;`,
      `const documents = [];`,
    ];
    for (const sample of globals) expect(FORBIDDEN_GLOBALS.test(stripComments(sample)), sample).toBe(false);
  });

  it('no rule module imports three, three-mesh-bvh, postprocessing or howler', () => {
    const offenders = listRuleFiles(RULES_DIR)
      .filter((f) => FORBIDDEN_MODULES.test(f.code))
      .map((f) => f.relPath);
    expect(offenders).toEqual([]);
  });

  it('no rule module uses document or window', () => {
    const offenders = listRuleFiles(RULES_DIR)
      .filter((f) => FORBIDDEN_GLOBALS.test(f.code))
      .map((f) => f.relPath);
    expect(offenders).toEqual([]);
  });
});
