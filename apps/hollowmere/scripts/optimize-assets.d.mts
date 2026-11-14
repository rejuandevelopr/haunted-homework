/** Type declarations for optimize-assets.mjs, so tests can import it under strict TypeScript. */
export interface OptimizeArgs {
  in: string;
  out: string;
  textureSize: number;
}

export function parseArgs(argv: string[]): OptimizeArgs;
export function outputPathFor(file: string, inDir: string, outDir: string): string;
export function optimizeAll(args: OptimizeArgs): Promise<number>;
