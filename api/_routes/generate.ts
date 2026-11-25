import { generateHandler } from '../_lib/wiringGenerate';

/** POST /api/generate. See `_lib/generateHandler.ts`. */
export async function POST(request: Request): Promise<Response> {
  return generateHandler(request);
}
