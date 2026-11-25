/**
 * Connects the real services (Claude, Neon, environment) to the handlers. Route files call these once per
 * cold start. Tests do not import this file.
 */
import Anthropic from '@anthropic-ai/sdk';
import { createClaudeModel, MODEL_TIMEOUT_MS } from './claude';
import { createNeonDb } from './db';
import { EnvError, readEnv, readVars } from './env';
import { createGenerateHandler } from './generateHandler';
import { errorResponse } from './http';
import { createLoadHandler, createSaveHandler } from './packHandlers';

type Handler = (request: Request) => Promise<Response>;

/**
 * Builds a route handler on first use and keeps it for later calls. A missing or broken setting gives a
 * 503 and a log line that names the variable, never its value.
 *
 * @param build Makes the handler from `process.env`. It reads only the variables its route needs.
 */
export function lazyHandler(build: (source: Readonly<Record<string, string | undefined>>) => Handler): Handler {
  let handler: Handler | undefined;
  return async (request) => {
    if (!handler) {
      try {
        handler = build(process.env);
      } catch (error) {
        console.error(error instanceof EnvError ? error.message : 'The API could not start.');
        return errorResponse('upstream_unavailable', 'The spirits are not answering right now. Please try again later.');
      }
    }
    return handler(request);
  };
}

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

/** Handler for `POST /api/pack`. Needs only the database and the salt. */
export const saveHandler: Handler = lazyHandler((source) => {
  const vars = readVars(source, ['DATABASE_URL', 'IP_HASH_SALT']);
  return createSaveHandler({ db: createNeonDb(vars.DATABASE_URL ?? ''), now: () => new Date(), ipHashSalt: vars.IP_HASH_SALT ?? '' });
});

/** Handler for `GET /api/pack/:id`. Needs only the database, so shared lessons load even if the Claude key is missing. */
export const loadHandler: Handler = lazyHandler((source) => {
  const vars = readVars(source, ['DATABASE_URL']);
  return createLoadHandler({ db: createNeonDb(vars.DATABASE_URL ?? '') });
});
