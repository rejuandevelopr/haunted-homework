import { loadHandler } from '../_lib/wiring';

/** GET /api/pack/:id. See `_lib/packHandlers.ts`. */
export async function GET(request: Request): Promise<Response> {
  return loadHandler(request);
}
