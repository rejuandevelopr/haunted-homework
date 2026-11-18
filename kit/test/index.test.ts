import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as kit from '../src/index';
import fractionsPack from './fixtures/fractions-grade5.json';

const KIT_ROOT = join(import.meta.dirname, '..');

/** Names the public API must export. */
const PUBLIC_VALUES = [
  'validatePack',
  'checkAnswer',
  'createSession',
  'next',
  'buildReport',
  'reportToText',
  'reportToJson',
  'parseFraction',
  'normalise',
  'fractionEquals',
  'healthLabel',
  'pickLine',
  'wrongAnswerLines',
  'toJsonSchema',
  'questionPackSchema',
  'PALETTE',
  'KIT_VERSION',
];

/** Internal helpers that must stay out of the public API. */
const INTERNAL_NAMES = ['clampDifficulty', 'addPoints', 'packRules', 'UNSAFE_WORDS'];

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...sourceFiles(path));
    else if (name.endsWith('.ts')) files.push(path);
  }
  return files;
}

describe('public API (index.ts)', () => {
  it('exports the documented functions and constants', () => {
    for (const name of PUBLIC_VALUES) {
      expect(kit, name).toHaveProperty(name);
    }
  });

  it('does not export internal helpers or rules', () => {
    for (const name of INTERNAL_NAMES) {
      expect(kit, name).not.toHaveProperty(name);
    }
  });

  it('exports only values with a defined value', () => {
    for (const [name, value] of Object.entries(kit)) {
      expect(value, name).not.toBeUndefined();
    }
  });
});

describe('TSDoc coverage', () => {
  it('puts a TSDoc comment above every exported declaration in src', () => {
    const missing: string[] = [];
    const declaration = /^export\s+(?:async\s+)?(?:function|const|interface|type|class|enum)\s+(\w+)/;
    for (const file of sourceFiles(join(KIT_ROOT, 'src'))) {
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        const match = declaration.exec(line);
        if (!match) return;
        const above = (lines[i - 1] ?? '').trim();
        if (!above.endsWith('*/')) missing.push(`${file}:${i + 1} ${match[1]}`);
      });
    }
    expect(missing).toEqual([]);
  });
});

describe('README example', () => {
  const readme = readFileSync(join(KIT_ROOT, 'README.md'), 'utf8');
  const block = /## Build your own game\s+```ts\r?\n([\s\S]*?)```/.exec(readme)?.[1] ?? '';
  const lines = block.trimEnd().split(/\r?\n/);

  it('is under 15 lines', () => {
    expect(block).not.toBe('');
    expect(lines.length).toBeLessThan(15);
  });

  it('runs against the kit and prints a report', () => {
    const body = lines.filter((line) => !line.startsWith('import ')).join('\n');
    const printed: string[] = [];
    const fakeConsole = { log: (text: string) => printed.push(text) };
    const askPlayer = () => 0;
    const names = ['validatePack', 'createSession', 'next', 'checkAnswer', 'buildReport', 'reportToText'] as const;
    const run = new Function(...names, 'raw', 'askPlayer', 'console', body);
    run(...names.map((name) => kit[name]), fractionsPack, askPlayer, fakeConsole);
    expect(printed.length).toBeGreaterThan(1);
    expect(printed.at(-1)).toContain('Haunted Homework report');
  });
});
