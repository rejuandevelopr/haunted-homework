import { ttsHandler } from '../_lib/wiringTts';

/** POST /api/tts. See `_lib/ttsHandler.ts`. */
export async function POST(request: Request): Promise<Response> {
  return ttsHandler(request);
}
