/**
 * Connects the real services (Neon, environment) to the save and load handlers. Route files call these once per
 * cold start. Tests do not import this file. The Claude client is wired in `wiringGenerate.ts`, so the save and
 * load routes do not carry it in their bundles.
 */
import { createNeonDb } from './db';
import { EnvError, readVars } from './env';
import { errorResponse } from './http';
import { createLoadHandler, createSaveHandler } from './packHandlers';

/** A route handler: a Web request in, a Web response out. */
export type Handler = (request: Request) => Promise<Response>;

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
