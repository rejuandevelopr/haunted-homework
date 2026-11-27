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

/** Settings of the voice route. */
export interface TtsEnv {
  readonly elevenLabsApiKey: string;
  readonly voiceId: string;
  readonly databaseUrl: string;
  readonly ipHashSalt: string;
  /** Most characters sent to ElevenLabs per UTC day, for all clients. 0 turns new voice clips off. */
  readonly dailyCharCap: number;
}

/** An ElevenLabs voice id is letters and digits. It goes into a URL path, so nothing else is accepted. */
const VOICE_ID_PATTERN = /^[A-Za-z0-9]{8,64}$/;

/**
 * @param source An environment object, normally `process.env`.
 * @throws EnvError when a variable is missing, `ELEVENLABS_VOICE_MORTIMER` is not a plain id, or
 *   `TTS_DAILY_CHAR_CAP` is not a whole number of 0 or more. Values never appear in the message.
 */
export function readTtsEnv(source: Readonly<Record<string, string | undefined>>): TtsEnv {
  const vars = readVars(source, ['ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_MORTIMER', 'DATABASE_URL', 'IP_HASH_SALT', 'TTS_DAILY_CHAR_CAP']);
  if (!VOICE_ID_PATTERN.test(vars.ELEVENLABS_VOICE_MORTIMER ?? '')) throw new EnvError('ELEVENLABS_VOICE_MORTIMER must be a voice id of letters and digits');
  if (!/^\d{1,9}$/.test(vars.TTS_DAILY_CHAR_CAP ?? '')) throw new EnvError('TTS_DAILY_CHAR_CAP must be a whole number of 0 or more');
  return {
    elevenLabsApiKey: vars.ELEVENLABS_API_KEY ?? '',
    voiceId: vars.ELEVENLABS_VOICE_MORTIMER ?? '',
    databaseUrl: vars.DATABASE_URL ?? '',
    ipHashSalt: vars.IP_HASH_SALT ?? '',
    dailyCharCap: Number(vars.TTS_DAILY_CHAR_CAP),
  };
}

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
