/**
 * Connects ElevenLabs, Neon and the environment to the voice handler. Only the tts route imports this file.
 * Tests do not import it.
 */
import { createNeonDb } from './db';
import { createElevenLabsSpeaker } from './elevenlabs';
import { readTtsEnv } from './env';
import { lazyHandler, type Handler } from './wiring';
import { createTtsHandler } from './ttsHandler';

/** Handler for `POST /api/tts` with the real ElevenLabs client. */
export const ttsHandler: Handler = lazyHandler((source) => {
  const env = readTtsEnv(source);
  return createTtsHandler({
    speaker: createElevenLabsSpeaker({ apiKey: env.elevenLabsApiKey, voiceId: env.voiceId }),
    db: createNeonDb(env.databaseUrl),
    now: () => new Date(),
    ipHashSalt: env.ipHashSalt,
    voiceId: env.voiceId,
    dailyCharCap: env.dailyCharCap,
  });
});
