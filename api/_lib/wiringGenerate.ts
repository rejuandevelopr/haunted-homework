/**
 * Connects Claude, Neon and the environment to the generate handler. Only the generate route imports this file,
 * so the Claude client is not bundled into the save and load routes. Tests do not import it.
 */
import Anthropic from '@anthropic-ai/sdk';
import { createClaudeModel, MODEL_TIMEOUT_MS } from './claude';
import { createNeonDb } from './db';
import { readEnv } from './env';
import { createGenerateHandler } from './generateHandler';
import { lazyHandler, type Handler } from './wiring';

/** Handler for `POST /api/generate` with the real Claude client. */
export const generateHandler: Handler = lazyHandler((source) => {
  const env = readEnv(source);
  const client = new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 0, timeout: MODEL_TIMEOUT_MS });
  return createGenerateHandler({
    model: createClaudeModel({ client: { messages: { create: (params) => client.messages.create(params) } }, model: env.anthropicModel }),
    db: createNeonDb(env.databaseUrl),
    now: () => new Date(),
    ipHashSalt: env.ipHashSalt,
    dailyCap: env.generateDailyCap,
  });
});
