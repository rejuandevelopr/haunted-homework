// Structure tests for the app boundary (design section 9 and "Testing strategy").
// Each rule reads the source files under src/ and fails when a file breaks it.
// Later tasks add rules below the shared helpers.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NARRATOR_LINES } from '@hlk/kit';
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

describe('kit boundary: no path into kit/src (requirement 1.1)', () => {
  // Any module name that has `kit/src` in it: '../../kit/src/engine/session', '@hlk/kit/src/index', 'kit/src/x'.
  const KIT_SRC = moduleLoadPattern('[^\'"`]*kit/src[^\'"`]*');

  it('matcher detects every way of loading a path into kit/src', () => {
    const violations = [
      `import { next } from '../../../kit/src/engine/session';`,
      `import { next } from "@hlk/kit/src/engine/session";`,
      `import type { SessionState } from '../../kit/src/index';`,
      `export * from '../../kit/src';`,
      `import '../kit/src/ui/tokens';`,
      `const k = await import('../../kit/src/index');`,
      `const k = require("../../kit/src/index");`,
      `import {\n  next,\n} from\n  '../../kit/src/engine/session';`,
    ];
    for (const sample of violations) {
      expect(KIT_SRC.test(sample), sample).toBe(true);
    }
  });

  it('matcher ignores the package entry and other imports', () => {
    const clean = [
      `import { createSession } from '@hlk/kit';`,
      `import type { QuestionPack } from "@hlk/kit";`,
      `import x from './kitHelpers';`,
      `expect(shouldScan('kit/src/ui/tokens.ts')).toBe(false);`,
    ];
    for (const sample of clean) {
      expect(KIT_SRC.test(sample), sample).toBe(false);
    }
  });

  it('no file in src/ imports from a path containing kit/src', () => {
    expect(filesMatching(listSourceFiles(), KIT_SRC)).toEqual([]);
  });
});

describe('kit boundary: the app never rewrites kit rules (requirement 1.7)', () => {
  const KIT_NAMES = ['checkAnswer', 'pointsForAnswer', 'updateDifficulty', 'buildReport', 'healthLabel'] as const;

  /** A declaration of the name: `function name`, `const|let|var name`, or `class name`. Imports and re-exports do not match. */
  function declarationOf(name: string): RegExp {
    return new RegExp(`\\b(?:function\\s*\\*?\\s+|const\\s+|let\\s+|var\\s+|class\\s+)${name}\\b`);
  }

  it('matcher detects declarations of a kit name', () => {
    const violations = [
      `function checkAnswer(q, r) { return true; }`,
      `export function pointsForAnswer() {}`,
      `export async function  updateDifficulty() {}`,
      `const buildReport = () => null;`,
      `export const healthLabel = (wax: number) => 'x';`,
      `let healthLabel;`,
      `var checkAnswer = 1;`,
    ];
    for (const sample of violations) {
      const hit = KIT_NAMES.some((name) => declarationOf(name).test(sample));
      expect(hit, sample).toBe(true);
    }
  });

  it('matcher ignores imports, re-exports and calls', () => {
    const clean = [
      `import { checkAnswer, buildReport } from '@hlk/kit';`,
      `export { healthLabel, MAX_WAX } from '@hlk/kit';`,
      `export { healthLabel, MAX_WAX };`,
      `const result = checkAnswer(question, response);`,
      `const label = healthLabel(wax);`,
      `function checkAnswerPreview() {}`,
    ];
    for (const sample of clean) {
      const hit = KIT_NAMES.some((name) => declarationOf(name).test(sample));
      expect(hit, sample).toBe(false);
    }
  });

  for (const name of KIT_NAMES) {
    it(`no file in src/ declares its own ${name}`, () => {
      expect(filesMatching(listSourceFiles(), declarationOf(name))).toEqual([]);
    });
  }
});

describe('kit boundary: only SessionHost calls createSession or next (requirements 1.5, 1.8)', () => {
  const SESSION_HOST = 'game/SessionHost.ts';

  /** Block comments and whole line or trailing `//` comments, so prose that mentions `next (` is not a call. */
  function stripComments(text: string): string {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  }

  const CREATE_CALL = /\bcreateSession\s*\(/;
  const NEXT_CALL = /(?<![.\w$])next\s*\(/;
  // `import { next } from '@hlk/kit'`, `import { type X, createSession as c } from "@hlk/kit"`, `export { next } from '@hlk/kit'`.
  const NAMED_IMPORT = /\b(?:import|export)\s*(?:type\s*)?\{[^}]*\b(?:createSession|next)\b[^}]*\}\s*from\s*['"`]@hlk\/kit['"`]/;
  // `import * as kit from '@hlk/kit'` would hide `kit.next(...)` from the call patterns.
  const NAMESPACE_IMPORT = /\bimport\s*\*\s*as\s+\w+\s+from\s*['"`]@hlk\/kit['"`]/;

  function usesSessionApi(text: string): boolean {
    const code = stripComments(text);
    return [CREATE_CALL, NEXT_CALL, NAMED_IMPORT, NAMESPACE_IMPORT].some((pattern) => pattern.test(code));
  }

  it('matcher detects calls, named imports and namespace imports of the session API', () => {
    const violations = [
      `const s = createSession(pack, { seed: 1 });`,
      `const s = kit.createSession (pack, { seed: 1 });`,
      `state = next(state, { type: 'resetStreak' });`,
      `return next (state, event);`,
      `import { createSession } from '@hlk/kit';`,
      `import { type SessionState, next } from "@hlk/kit";`,
      `import {\n  checkAnswer,\n  next as kitNext,\n} from '@hlk/kit';`,
      `export { next } from '@hlk/kit';`,
      `import * as kit from '@hlk/kit';`,
    ];
    for (const sample of violations) {
      expect(usesSessionApi(sample), sample).toBe(true);
    }
  });

  it('matcher ignores comments, other names and other imports', () => {
    const clean = [
      `// SessionHost calls createSession(pack) and next(state) for us.`,
      `/* next (state, event) is the kit call */`,
      `const x = 1; // then next(x)`,
      `import { checkAnswer, validatePack, type SessionState } from '@hlk/kit';`,
      `import type { QuestionPack } from '@hlk/kit';`,
      `const label = enterNextZone(progress);`,
      `const n = iterator.next();`,
      `function typesForNextPick() {}`,
      `const nextQuestion = host.state.current;`,
    ];
    for (const sample of clean) {
      expect(usesSessionApi(sample), sample).toBe(false);
    }
  });

  it('only src/game/SessionHost.ts uses createSession or next (test files excluded)', () => {
    const files = listSourceFiles().filter((f) => !f.relPath.endsWith('.test.ts'));
    const users = files.filter((f) => usesSessionApi(f.text)).map((f) => f.relPath);
    // SessionHost must be on the list, so the rule cannot pass by matching nothing.
    expect(users).toEqual([SESSION_HOST]);
  });
});

describe('kit boundary: no failure wording anywhere (requirement 11.11)', () => {
  // The candle relights, so the player never sees a failure message. The phrases are matched ignoring case.
  const FAILURE_WORDING = /game\s+over|you\s+died|you\s+lose/i;

  /** Every .css file under src/, as source files. */
  function listStyleFiles(dir: string, out: SourceFile[]): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) listStyleFiles(full, out);
      else if (path.extname(entry.name) === '.css') {
        out.push({ relPath: path.relative(SRC_DIR, full).split(path.sep).join('/'), text: readFileSync(full, 'utf8') });
      }
    }
  }

  /** Source, styles and the page markup (`index.html`). Content shown to the player comes from these. */
  function listPlayerFacingFiles(): SourceFile[] {
    const files = listSourceFiles();
    listStyleFiles(SRC_DIR, files);
    const indexPath = path.join(SRC_DIR, '..', 'index.html');
    files.push({ relPath: '../index.html', text: readFileSync(indexPath, 'utf8') });
    return files;
  }

  it('matcher detects the failure phrases in any case and spacing', () => {
    for (const sample of ['GAME OVER', 'Game over', 'game  over', 'You died', 'you lose', 'YOU LOSE!', 'show game\nover']) {
      expect(FAILURE_WORDING.test(sample), sample).toBe(true);
    }
  });

  it('matcher ignores harmless text', () => {
    for (const sample of ['the game is over there', 'you lost a candle', 'lose', 'a candle that went out']) {
      expect(FAILURE_WORDING.test(sample), sample).toBe(false);
    }
  });

  it('no source, style or markup text contains "game over", "you died" or "you lose"', () => {
    const files = listPlayerFacingFiles();
    expect(files.some((f) => f.relPath === '../index.html')).toBe(true);
    expect(files.some((f) => f.relPath.endsWith('.css'))).toBe(true);
    expect(filesMatching(files, FAILURE_WORDING)).toEqual([]);
  });

  it('no kit narrator line contains them either', () => {
    for (const lines of Object.values(NARRATOR_LINES)) {
      for (const line of lines) expect(FAILURE_WORDING.test(line), line).toBe(false);
    }
  });
});
