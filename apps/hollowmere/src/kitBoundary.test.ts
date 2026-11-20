// Structure tests for the app boundary (design section 9 and "Testing strategy").
// Each rule reads the source files under src/ and fails when a file breaks it.
// Later tasks add rules below the shared helpers (5.9, 7.6, 13.3).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const THIS_FILE = fileURLToPath(import.meta.url);
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs']);

export interface SourceFile {
  /** Path relative to src/, with forward slashes. */
  readonly relPath: string;
  readonly text: string;
}

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
}

/** Reads every .ts, .tsx, .js and .mjs file under src/, except this test file. */
export function listSourceFiles(): SourceFile[] {
  const paths: string[] = [];
  walk(SRC_DIR, paths);
  return paths
    .filter((p) => path.resolve(p) !== path.resolve(THIS_FILE))
    .sort()
    .map((p) => ({
      relPath: path.relative(SRC_DIR, p).split(path.sep).join('/'),
      text: readFileSync(p, 'utf8'),
    }));
}

/** Returns the relative paths of the files whose text matches the pattern. */
export function filesMatching(files: readonly SourceFile[], pattern: RegExp): string[] {
  return files.filter((f) => pattern.test(f.text)).map((f) => f.relPath);
}

/**
 * Builds a pattern that matches any way of loading a module by name:
 * `import x from 'm'`, `export * from 'm'`, `import 'm'`, `import('m')` and `require('m')`.
 * `moduleNames` is a regex source for the module name, subpaths included by the caller.
 */
export function moduleLoadPattern(moduleNames: string): RegExp {
  const quote = '[\'"`]';
  return new RegExp(`(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)${quote}(?:${moduleNames})${quote}`);
}

describe('kit boundary: file listing', () => {
  it('scans at least one source file', () => {
    expect(listSourceFiles().length).toBeGreaterThan(0);
  });
});

describe('kit boundary: no Playwright in src/', () => {
  const PLAYWRIGHT = moduleLoadPattern('playwright(?:-core)?(?:/[^\'"`]*)?');

  it('matcher detects every way of loading playwright or playwright-core', () => {
    const violations = [
      `import { chromium } from 'playwright';`,
      `import { chromium } from "playwright-core";`,
      `import * as pw from 'playwright-core/lib/x';`,
      `import type { Page } from 'playwright-core';`,
      `export { chromium } from 'playwright';`,
      `import 'playwright';`,
      `import {\n  chromium,\n} from\n  'playwright-core';`,
      `const pw = await import('playwright');`,
      `const pw = await import( "playwright-core" );`,
      `const pw = require('playwright');`,
      `const pw = require("playwright-core");`,
    ];
    for (const sample of violations) {
      expect(PLAYWRIGHT.test(sample), sample).toBe(true);
    }
  });

  it('matcher ignores unrelated imports', () => {
    const clean = [
      `import * as THREE from 'three';`,
      `import { createSession } from '@hlk/kit';`,
      `import x from './playwright-helpers';`,
      `const label = 'playwright';`,
    ];
    for (const sample of clean) {
      expect(PLAYWRIGHT.test(sample), sample).toBe(false);
    }
  });

  it('no file in src/ imports playwright or playwright-core', () => {
    const files = listSourceFiles();
    expect(files.length).toBeGreaterThan(0);
    expect(filesMatching(files, PLAYWRIGHT)).toEqual([]);
  });
});
