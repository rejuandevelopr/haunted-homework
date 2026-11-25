/**
 * Reads the API settings from environment variables. Nothing here has a default except the model.
 * Errors name the missing variables and never include a value, so a log line cannot leak a key.
 */

/** Model used when `ANTHROPIC_MODEL` is not set. */
export const DEFAULT_MODEL = 'claude-haiku-5-5';

/** Validated API settings. */
export interface ApiEnv {
  readonly anthropicApiKey: string;
  readonly anthropicModel: string;
  readonly databaseUrl: string;
  readonly ipHashSalt: string;
  /** Most generations allowed per UTC day, for all clients. 0 turns generation off. */
  readonly generateDailyCap: number;
}

/**
 * Reads only the variables a route needs, so loading a shared pack does not depend on the Claude key.
 *
 * @param source An environment object, normally `process.env`.
 * @param names Variables that must be set and not blank.
 * @returns The trimmed values by name.
 * @throws EnvError naming the missing variables. Values never appear in the message.
 */
export function readVars(source: Readonly<Record<string, string | undefined>>, names: readonly string[]): Record<string, string> {
  const missing = names.filter((name) => (source[name] ?? '').trim() === '');
  if (missing.length > 0) throw new EnvError(`Missing environment variables: ${missing.join(', ')}`);
  return Object.fromEntries(names.map((name) => [name, (source[name] ?? '').trim()]));
}

/** Raised when a required variable is missing or malformed. The message holds names only. */
export class EnvError extends Error {}

/**
 * @param source An environment object, normally `process.env`.
 * @throws EnvError when a required variable is missing, or `GENERATE_DAILY_CAP` is not a whole number of 0 or more.
 */
export function readEnv(source: Readonly<Record<string, string | undefined>>): ApiEnv {
  const missing = ['ANTHROPIC_API_KEY', 'DATABASE_URL', 'IP_HASH_SALT', 'GENERATE_DAILY_CAP'].filter(
    (name) => (source[name] ?? '').trim() === '',
  );
  if (missing.length > 0) throw new EnvError(`Missing environment variables: ${missing.join(', ')}`);

  const capText = (source.GENERATE_DAILY_CAP ?? '').trim();
  if (!/^\d{1,9}$/.test(capText)) throw new EnvError('GENERATE_DAILY_CAP must be a whole number of 0 or more');

  return {
    anthropicApiKey: (source.ANTHROPIC_API_KEY ?? '').trim(),
    anthropicModel: (source.ANTHROPIC_MODEL ?? '').trim() || DEFAULT_MODEL,
    databaseUrl: (source.DATABASE_URL ?? '').trim(),
    ipHashSalt: (source.IP_HASH_SALT ?? '').trim(),
    generateDailyCap: Number(capText),
  };
}
