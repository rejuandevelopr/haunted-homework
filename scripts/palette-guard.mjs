#!/usr/bin/env node
/**
 * palette-guard: warns about hard-coded colors in Hollowmere source that are not palette tokens.
 *
 * Used by a Kiro "File Saved" hook (Run Command). The hook event arrives as JSON on stdin.
 * For manual testing pass a file path instead:
 *
 *   node scripts/palette-guard.mjs apps/hollowmere/src/render/Embers.ts
 *
 * It scans apps/hollowmere/src (not test files, palette.ts or atlasRemap.ts) for #RRGGBB, 0xRRGGBB
 * and new Color(...) with literal numbers or hex. Every color that is not a token in
 * apps/hollowmere/src/render/palette.ts (PALETTE and SKY_PALETTE) prints one line:
 *
 *   <file>:<line>: <color> is not a palette token. Nearest: <token> (#RRGGBB)
 *
 * Prints nothing for a clean file. Always exits 0, so it never blocks a save.
 *
 * For a literal that is a math value and not a visible color (a white tint multiplier, a black
 * "no glow" emissive), add a `palette-guard-ignore` comment on the same line, with a reason:
 *
 *   emissive: new Color(0x000000), // palette-guard-ignore: black means no glow
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SRC_DIR = 'apps/hollowmere/src';
export const PALETTE_FILE = `${SRC_DIR}/render/palette.ts`;

const SKIPPED_FILES = new Set([PALETTE_FILE, `${SRC_DIR}/render/atlasRemap.ts`].map((f) => f.toLowerCase()));
const SCANNED_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/i;

/** True when a repo relative path (forward slashes) should be scanned. */
export function shouldScan(relPath) {
  const lower = relPath.toLowerCase();
  if (!lower.startsWith(`${SRC_DIR}/`)) return false;
  if (!SCANNED_EXTENSIONS.has(path.posix.extname(lower))) return false;
  if (TEST_FILE.test(lower)) return false;
  return !SKIPPED_FILES.has(lower);
}

/**
 * Reads the tokens from the text of palette.ts (PALETTE and SKY_PALETTE).
 * Parsing the text keeps palette.ts the single source of truth without importing three.js.
 * @returns {{ name: string, hex: number }[]}
 */
export function parsePalette(text) {
  const entries = [];
  for (const name of ['PALETTE', 'SKY_PALETTE']) {
    const block = new RegExp(`export const ${name}\\s*=\\s*\\{([\\s\\S]*?)\\}\\s*as const`).exec(text);
    if (!block) continue;
    const entry = /['"]?([A-Za-z][\w-]*)['"]?\s*:\s*['"]#([0-9a-fA-F]{6})['"]/g;
    for (const m of (block[1] ?? '').matchAll(entry)) {
      entries.push({ name: m[1] ?? '', hex: Number.parseInt(m[2] ?? '0', 16) });
    }
  }
  if (entries.length === 0) throw new Error(`no palette tokens found in ${PALETTE_FILE}`);
  return entries;
}

/** '#RRGGBB' for a 24 bit number. */
export function toHexString(hex) {
  return `#${hex.toString(16).padStart(6, '0').toUpperCase()}`;
}

function rgb(hex) {
  return { r: (hex >> 16) & 0xff, g: (hex >> 8) & 0xff, b: hex & 0xff };
}

/** Squared "redmean" distance, the same measure palette.ts uses for nearestToken. */
function distanceSq(a, b) {
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
}

/** The palette entry closest to a color. Ties go to the earlier entry. */
export function nearestToken(hex, palette) {
  const target = rgb(hex);
  let best = palette[0];
  let bestDistance = Infinity;
  for (const entry of palette) {
    const distance = distanceSq(target, rgb(entry.hex));
    if (distance < bestDistance) {
      best = entry;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Copy of the source with comments replaced by spaces, so offsets and line numbers still match.
 * Strings, template literals and regex literals are kept as they are.
 */
export function stripComments(src) {
  const n = src.length;
  let out = '';
  let i = 0;
  let lastSignificant = '';
  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      while (i < n && src[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }
    if (c === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < n) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const start = i;
      i++;
      while (i < n && src[i] !== c) {
        if (src[i] === '\n' && c !== '`') break;
        if (src[i] === '\\') i++;
        i++;
      }
      if (src[i] === c) i++;
      i = Math.min(i, n);
      out += src.slice(start, i);
      lastSignificant = c;
      continue;
    }
    if (c === '/' && (lastSignificant === '' || '(,=:[!&|?{};+-*%<>~^'.includes(lastSignificant))) {
      const start = i;
      let inClass = false;
      i++;
      while (i < n && src[i] !== '\n') {
        const ch = src[i];
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) {
          i++;
          break;
        }
        i++;
      }
      i = Math.min(i, n);
      out += src.slice(start, i);
      lastSignificant = ')';
      continue;
    }
    out += c;
    if (!/\s/.test(c)) lastSignificant = c;
    i++;
  }
  return out;
}

const IGNORE_MARKER = /\bpalette-guard-ignore\b/;

/**
 * Line numbers (1 based) that carry a `palette-guard-ignore` comment. Only real comments count,
 * so the marker inside a string does nothing.
 * @returns {Set<number>}
 */
export function findIgnoredLines(source) {
  const stripped = stripComments(source);
  const commentByLine = new Map();
  let line = 1;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
    } else if (ch !== stripped[i]) {
      commentByLine.set(line, (commentByLine.get(line) ?? '') + ch);
    }
  }
  const ignored = new Set();
  for (const [number, text] of commentByLine) if (IGNORE_MARKER.test(text)) ignored.add(number);
  return ignored;
}

const HEX_CSS = /#([0-9a-fA-F]{6})(?![0-9a-zA-Z_])/g;
const HEX_NUMBER = /\b0[xX]([0-9a-fA-F]{6})(?![0-9a-zA-Z_])/g;
const NEW_COLOR = /\bnew\s+(?:THREE\s*\.\s*)?Color\s*\(([^()]*)\)/g;
const NUMBER_LITERAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** three.js reads the (r, g, b) form in linear space, so convert it to the sRGB number. */
function linearToSrgbHex(r, g, b) {
  const channel = (value) => {
    const c = Math.min(1, Math.max(0, value));
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(s * 255);
  };
  return (channel(r) << 16) | (channel(g) << 8) | channel(b);
}

/** The color of a new Color(...) argument list, or null when it is not made of literals. */
function colorFromArguments(args) {
  const parts = args.split(',').map((part) => part.trim());
  if (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  if (parts.length === 1) {
    const arg = parts[0] ?? '';
    let value;
    let m;
    if ((m = /^0[xX]([0-9a-fA-F]+)$/.exec(arg))) value = Number.parseInt(m[1] ?? '', 16);
    else if (/^\d+$/.test(arg)) value = Number(arg);
    else if ((m = /^(['"`])#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\1$/.exec(arg))) {
      const digits = m[2] ?? '';
      const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
      value = Number.parseInt(full, 16);
    } else return null;
    return value <= 0xffffff ? value : null;
  }
  if (parts.length === 3 && parts.every((part) => NUMBER_LITERAL.test(part))) {
    const [r, g, b] = parts.map(Number);
    return linearToSrgbHex(r ?? 0, g ?? 0, b ?? 0);
  }
  return null;
}

/**
 * Every hard-coded color in a source text, in file order, comments ignored.
 * @returns {{ line: number, hex: number, source: string }[]}
 */
export function findColors(source) {
  const text = stripComments(source);
  const found = [];
  const colorCalls = [];

  for (const m of text.matchAll(NEW_COLOR)) {
    colorCalls.push([m.index, m.index + m[0].length]);
    const hex = colorFromArguments(m[1] ?? '');
    if (hex !== null) found.push({ index: m.index, hex, source: m[0].replace(/\s+/g, ' ') });
  }
  for (const pattern of [HEX_CSS, HEX_NUMBER]) {
    for (const m of text.matchAll(pattern)) {
      if (colorCalls.some(([start, end]) => m.index >= start && m.index < end)) continue;
      found.push({ index: m.index, hex: Number.parseInt(m[1] ?? '0', 16), source: m[0] });
    }
  }

  found.sort((a, b) => a.index - b.index);
  let line = 1;
  let cursor = 0;
  return found.map(({ index, hex, source: literal }) => {
    for (; cursor < index; cursor++) if (text[cursor] === '\n') line++;
    return { line, hex, source: literal };
  });
}

/**
 * One warning line per color in the source that is not a palette token.
 * @param {string} source file text
 * @param {string} displayPath path shown in each line
 * @param {{ name: string, hex: number }[]} palette
 */
export function scanSource(source, displayPath, palette) {
  const allowed = new Set(palette.map((entry) => entry.hex));
  const ignored = findIgnoredLines(source);
  const lines = [];
  for (const { line, hex, source: literal } of findColors(source)) {
    if (allowed.has(hex) || ignored.has(line)) continue;
    const normalized = toHexString(hex);
    const label = literal.toLowerCase() === normalized.toLowerCase() ? normalized : `${normalized} (${literal})`;
    const nearest = nearestToken(hex, palette);
    if (!nearest) continue;
    lines.push(
      `${displayPath}:${line}: ${label} is not a palette token. Nearest: ${nearest.name} (${toHexString(nearest.hex)})`,
    );
  }
  return lines;
}

// Keys that hold paths but never the saved file.
const IGNORED_KEYS = new Set(['cwd', 'summary_path', 'transcript_path', 'session_id', 'hook_event_name']);
const PATH_KEY = /path|file|uri/i;

function toFsPath(value) {
  if (!value.startsWith('file://')) return value;
  try {
    return fileURLToPath(value);
  } catch {
    return value;
  }
}

/**
 * Candidate file paths in a hook payload. The File Saved payload is not documented field by field,
 * so this takes every string under a key that looks like a path (file_path, filePath, path, file,
 * uri, files, paths, also nested). Candidates that are not real files are dropped later.
 */
export function extractPaths(payload) {
  const found = [];
  const visit = (value, depth, pathLike) => {
    if (value == null || depth > 6) return;
    if (typeof value === 'string') {
      if (pathLike && value.length > 0 && value.length < 1000 && !value.includes('\n')) found.push(toFsPath(value));
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1, pathLike);
    } else if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (!IGNORED_KEYS.has(key)) visit(child, depth + 1, PATH_KEY.test(key));
      }
    }
  };
  visit(payload, 0, false);
  return [...new Set(found)];
}

function existingFile(candidate, bases) {
  for (const base of bases) {
    try {
      const resolved = path.resolve(base, candidate);
      if (fs.statSync(resolved, { throwIfNoEntry: false })?.isFile()) return resolved;
    } catch {
      // Names that are not valid paths (null bytes, too long) are not files.
    }
  }
  return null;
}

function toRepoRelative(absolute, root) {
  const rel = path.relative(root, absolute);
  if (rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

function candidatesFrom(stdinText) {
  const text = stdinText.replace(/^\uFEFF/, '').trim();
  if (text === '') return { candidates: [], cwd: null };
  try {
    const payload = JSON.parse(text);
    const cwd = payload && typeof payload.cwd === 'string' ? payload.cwd : null;
    return { candidates: extractPaths(payload), cwd };
  } catch {
    // Not JSON: accept a bare path on one line.
    return { candidates: text.includes('\n') ? [] : [toFsPath(text)], cwd: null };
  }
}

/**
 * Runs the guard and returns the warning lines.
 * @param {{ argv?: string[], stdinText?: string, root?: string, cwd?: string }} options
 *   argv: file paths from the command line (win over stdin). stdinText: the hook payload.
 *   root: repo root. cwd: base for relative paths.
 */
export function run({ argv = [], stdinText = '', root = defaultRoot, cwd = process.cwd() } = {}) {
  const bases = [cwd, root];
  let candidates = argv;
  if (argv.length === 0) {
    const fromPayload = candidatesFrom(stdinText);
    candidates = fromPayload.candidates;
    if (fromPayload.cwd) bases.unshift(fromPayload.cwd);
  }

  const lines = [];
  let palette = null;
  for (const candidate of new Set(candidates)) {
    const absolute = existingFile(candidate, bases);
    if (!absolute) continue;
    const rel = toRepoRelative(absolute, root);
    if (!rel || !shouldScan(rel)) continue;
    palette ??= parsePalette(fs.readFileSync(path.join(root, PALETTE_FILE), 'utf8'));
    lines.push(...scanSource(fs.readFileSync(absolute, 'utf8'), rel, palette));
  }
  return lines;
}

function readStdin(timeoutMs) {
  return new Promise((resolve) => {
    const chunks = [];
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      process.stdin.destroy();
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    // Some Kiro versions leave stdin open, so do not wait for it forever.
    const timer = setTimeout(finish, timeoutMs);
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
  });
}

async function main() {
  const argv = process.argv.slice(2);
  let stdinText = '';
  if (argv.length === 0) {
    if (process.stdin.isTTY) {
      process.stderr.write('usage: node scripts/palette-guard.mjs <file>   (or pipe a Kiro hook payload on stdin)\n');
      return;
    }
    stdinText = await readStdin(3000);
  }
  const lines = run({ argv, stdinText });
  if (lines.length > 0) process.stdout.write(`${lines.join('\n')}\n`);
}

const isEntryPoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (isEntryPoint) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`palette-guard: ${error instanceof Error ? error.message : String(error)}\n`);
  }
  process.exitCode = 0;
}
