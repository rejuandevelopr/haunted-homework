/** Type declarations for palette-guard.mjs, so tests can import it under strict TypeScript. */
export interface PaletteEntry {
  name: string;
  hex: number;
}

export interface FoundColor {
  line: number;
  hex: number;
  source: string;
}

export interface RunOptions {
  argv?: string[];
  stdinText?: string;
  root?: string;
  cwd?: string;
}

export const SRC_DIR: string;
export const PALETTE_FILE: string;

export function shouldScan(relPath: string): boolean;
export function parsePalette(text: string): PaletteEntry[];
export function toHexString(hex: number): string;
export function nearestToken(hex: number, palette: readonly PaletteEntry[]): PaletteEntry | undefined;
export function stripComments(src: string): string;
export function findIgnoredLines(source: string): Set<number>;
export function findColors(source: string): FoundColor[];
export function scanSource(source: string, displayPath: string, palette: readonly PaletteEntry[]): string[];
export function extractPaths(payload: unknown): string[];
export function run(options?: RunOptions): string[];
