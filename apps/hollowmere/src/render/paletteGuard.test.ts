import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { PALETTE, SKY_PALETTE } from './palette';
import {
  PALETTE_FILE,
  extractPaths,
  findColors,
  parsePalette,
  run,
  scanSource,
  shouldScan,
  toHexString,
} from '../../../../scripts/palette-guard.mjs';

const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
const palette = parsePalette(fs.readFileSync(path.join(repoRoot, PALETTE_FILE), 'utf8'));

describe('parsePalette', () => {
  it('reads every token of palette.ts, so the guard cannot drift from it', () => {
    const expected = Object.entries({ ...PALETTE, ...SKY_PALETTE }).map(([name, hex]) => ({
      name,
      hex: Number.parseInt(hex.slice(1), 16),
    }));
    expect(palette).toEqual(expected);
  });
});

describe('scanSource', () => {
  const source = [
    "const a = '#F28C28';", // 1 pumpkin
    'const b = 0x142640;', // 2 night-navy
    "const c = '#ff0000';", // 3 not a token
    'const d = 0xFFFFFF;', // 4 not a token
    'const e = new Color(0x000000);', // 5 not a token, reported once
    'const f = new Color(1, 0.5, 0);', // 6 not a token
    'const g = new Color(someHex);', // 7 not a literal
    '// was #123456 before', // 8 comment
    'const h = 0x6d2b79f5;', // 9 eight digits, not a color
    "const i = new Color('#fff');", // 10 not a token
  ].join('\n');

  it('prints one line per color that is not a token, with file, line, color and nearest token', () => {
    const lines = scanSource(source, 'apps/hollowmere/src/x.ts', palette);
    expect(lines.map((l) => l.split(': ')[0])).toEqual([
      'apps/hollowmere/src/x.ts:3',
      'apps/hollowmere/src/x.ts:4',
      'apps/hollowmere/src/x.ts:5',
      'apps/hollowmere/src/x.ts:6',
      'apps/hollowmere/src/x.ts:10',
    ]);
    expect(lines[0]).toBe(
      'apps/hollowmere/src/x.ts:3: #FF0000 is not a palette token. Nearest: blood-candy (#D9344A)',
    );
    expect(lines[1]).toContain('#FFFFFF (0xFFFFFF) is not a palette token. Nearest:');
    expect(lines[2]).toContain('#000000 (new Color(0x000000))');
    expect(lines[3]).toContain('#FFBC00 (new Color(1, 0.5, 0))');
  });

  it('prints nothing for a clean file', () => {
    expect(scanSource("const a = '#f28c28';\nconst b = 0x0b1424;\n", 'x.ts', palette)).toEqual([]);
  });

  it('never warns for a palette token in any case or notation', () => {
    const tokens = palette.map((entry) => entry.hex);
    fc.assert(
      fc.property(fc.constantFrom(...tokens), fc.boolean(), fc.boolean(), (hex, upper, asNumber) => {
        const digits = hex.toString(16).padStart(6, '0');
        const text = asNumber ? `0x${digits}` : `#${upper ? digits.toUpperCase() : digits}`;
        expect(scanSource(`const c = ${text};`, 'x.ts', palette)).toEqual([]);
      }),
    );
  });

  it('skips a line with a palette-guard-ignore comment, and only that line', () => {
    const text = [
      'const a = new Color(0xffffff); // palette-guard-ignore: identity tint', // 1 ignored
      'const b = new Color(0x000000); /* palette-guard-ignore */', // 2 ignored
      'const c = new Color(0xffffff);', // 3 reported
      "const d = '#ff0000 palette-guard-ignore';", // 4 marker in a string, reported
    ].join('\n');
    const lines = scanSource(text, 'x.ts', palette);
    expect(lines.map((l) => l.split(': ')[0])).toEqual(['x.ts:3', 'x.ts:4']);
  });

  it('numbers lines correctly around block comments and multi line calls', () => {
    const text = '/* a\n b */\nconst x = new Color(\n  0x123456,\n);\n';
    expect(findColors(text).map((c) => [c.line, toHexString(c.hex)])).toEqual([[3, '#123456']]);
  });
});

describe('shouldScan', () => {
  it('scans source under apps/hollowmere/src', () => {
    expect(shouldScan('apps/hollowmere/src/render/Embers.ts')).toBe(true);
  });

  it('skips other places, test files, palette.ts and atlasRemap.ts', () => {
    expect(shouldScan('apps/seance/src/main.ts')).toBe(false);
    expect(shouldScan('kit/src/ui/tokens.ts')).toBe(false);
    expect(shouldScan('apps/hollowmere/scripts/shot.mjs')).toBe(false);
    expect(shouldScan('apps/hollowmere/src/render/lighting.test.ts')).toBe(false);
    expect(shouldScan('apps/hollowmere/src/render/palette.ts')).toBe(false);
    expect(shouldScan('apps/hollowmere/src/render/atlasRemap.ts')).toBe(false);
    expect(shouldScan('apps/hollowmere/src/level/street.layout.json')).toBe(false);
  });
});

describe('extractPaths', () => {
  it('finds the saved file in the usual payload shapes and ignores cwd', () => {
    expect(extractPaths({ cwd: '/work', file_path: 'a.ts' })).toEqual(['a.ts']);
    expect(extractPaths({ tool_input: { path: 'b.ts' } })).toEqual(['b.ts']);
    expect(extractPaths({ files: ['c.ts', { filePath: 'd.ts' }] })).toEqual(['c.ts', 'd.ts']);
    expect(extractPaths({ hook_event_name: 'PostFileSave', session_id: 's' })).toEqual([]);
  });
});

describe('run', () => {
  let root = '';

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'palette-guard-'));
    const write = (rel: string, text: string) => {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    write(PALETTE_FILE, "export const PALETTE = {\n  pumpkin: '#F28C28',\n  'blood-candy': '#D9344A',\n} as const;\n");
    write('apps/hollowmere/src/level/dirty.ts', "const c = '#ff0000';\n");
    write('apps/hollowmere/src/level/clean.ts', "const c = '#f28c28';\n");
    write('apps/hollowmere/src/level/dirty.test.ts', "const c = '#ff0000';\n");
    write('apps/hollowmere/src/render/atlasRemap.ts', "const c = '#ff0000';\n");
    write('apps/seance/src/dirty.ts', "const c = '#ff0000';\n");
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const expectedLine =
    'apps/hollowmere/src/level/dirty.ts:1: #FF0000 is not a palette token. Nearest: blood-candy (#D9344A)';

  it('checks a path given as an argument, relative or absolute', () => {
    expect(run({ argv: ['apps/hollowmere/src/level/dirty.ts'], root, cwd: root })).toEqual([expectedLine]);
    expect(run({ argv: [path.join(root, 'apps/hollowmere/src/level/dirty.ts')], root, cwd: root })).toEqual([
      expectedLine,
    ]);
  });

  it('checks the file named in a hook payload on stdin', () => {
    const payload = JSON.stringify({
      hook_event_name: 'PostFileSave',
      cwd: root,
      file_path: path.join(root, 'apps/hollowmere/src/level/dirty.ts'),
    });
    expect(run({ stdinText: payload, root, cwd: os.tmpdir() })).toEqual([expectedLine]);
  });

  it('prints nothing for clean, skipped, outside, missing and unreadable input', () => {
    for (const file of [
      'apps/hollowmere/src/level/clean.ts',
      'apps/hollowmere/src/level/dirty.test.ts',
      'apps/hollowmere/src/render/atlasRemap.ts',
      'apps/seance/src/dirty.ts',
      'apps/hollowmere/src/level/missing.ts',
    ]) {
      expect(run({ argv: [file], root, cwd: root })).toEqual([]);
    }
    expect(run({ stdinText: 'not json {', root, cwd: root })).toEqual([]);
    expect(run({ stdinText: '', root, cwd: root })).toEqual([]);
  });
});

describe('command line', () => {
  it('exits 0 and prints nothing for garbage input', () => {
    const script = path.join(repoRoot, 'scripts/palette-guard.mjs');
    const output = execFileSync(process.execPath, [script], { input: 'garbage {', encoding: 'utf8' });
    expect(output).toBe('');
  });
});
