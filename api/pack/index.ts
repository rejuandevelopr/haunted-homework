import { saveHandler } from '../_lib/wiring';

/** POST /api/pack. See `_lib/packHandlers.ts`. */
export async function POST(request: Request): Promise<Response> {
  return saveHandler(request);
}
