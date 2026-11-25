/**
 * Connects the real services (Claude, Neon, environment) to the handlers. Route files call this once per
 * cold start. Tests do not import this file.
 */
import Anthropic from '@anthropic-ai/sdk';
import { createClaudeModel, MODEL_TIMEOUT_MS } from './claude';
import { createNeonDb, type Db } from './db';
import { EnvError, readEnv, type ApiEnv } from './env';
import { createGenerateHandler } from './generateHandler';
import { errorResponse } from './http';

type Handler = (request: Request) => Promise<Response>;

/**
 * Builds a route handler on first use and keeps it for later calls. A missing or broken setting gives a
 * 503 and a log line that names the variable, never its value.
 *
 * @param build Makes the handler from the checked environment.
 */
export function lazyHandler(build: (env: ApiEnv, db: Db) => Handler): Handler {
  let handler: Handler | undefined;
  return async (request) => {
    if (!handler) {
      try {
        const env = readEnv(process.env);
        handler = build(env, createNeonDb(env.databaseUrl));
      } catch (error) {
        console.error(error instanceof EnvError ? error.message : 'The API could not start.');
        return errorResponse('upstream_unavailable', 'The spirits are not answering right now. Please try again later.');
      }
    }
    return handler(request);
  };
}

/** Handler for `POST /api/generate` with the real Claude client. */
export const generateHandler: Handler = lazyHandler((env, db) => {
  const client = new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 0, timeout: MODEL_TIMEOUT_MS });
  return createGenerateHandler({
    model: createClaudeModel({ client: { messages: { create: (params) => client.messages.create(params) } }, model: env.anthropicModel }),
    db,
    now: () => new Date(),
    ipHashSalt: env.ipHashSalt,
    dailyCap: env.generateDailyCap,
  });
});
