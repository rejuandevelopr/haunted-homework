/**
 * Rate limits and the daily kill switch, kept in the `rate_limits` table. Each count goes up in one atomic
 * SQL statement, so two requests at the same moment cannot both slip under a limit. Keys hold a hash of the
 * client, never an IP address. If the database fails, these functions throw: callers must treat that as "no".
 */
import type { Db } from './db';

/** Generations allowed per client per hour. */
export const GENERATE_PER_HOUR = 5;
/** Saves allowed per client per hour. */
export const SAVE_PER_HOUR = 20;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** A fixed time window and when its counter may be deleted. */
export interface Window {
  /** Part of the counter key: `YYYYMMDDHH` for an hour, `YYYY-MM-DD` for a day (UTC). */
  readonly label: string;
  /** Seconds until the window ends, at least 1. */
  readonly retryAfterSeconds: number;
  /** The window end plus one hour. After this the counter row is useless. */
  readonly expiresAt: Date;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** @param now The current time. */
export function hourWindow(now: Date): Window {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours());
  const end = start + HOUR_MS;
  const label = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}`;
  return { label, retryAfterSeconds: Math.max(1, Math.ceil((end - now.getTime()) / 1000)), expiresAt: new Date(end + HOUR_MS) };
}

/** @param now The current time. */
export function dayWindow(now: Date): Window {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const end = start + DAY_MS;
  const label = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  return { label, retryAfterSeconds: Math.max(1, Math.ceil((end - now.getTime()) / 1000)), expiresAt: new Date(end + HOUR_MS) };
}

/** The answer of a limit check. */
export type RateDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly scope: 'client' | 'day'; readonly retryAfterSeconds: number };

/** Adds one to a counter, creating it at 1, and returns the new value. One statement, so it is atomic. */
async function increment(db: Db, key: string, expiresAt: Date): Promise<number> {
  const rows = await db.query(
    `INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, 1, $2::timestamptz)
     ON CONFLICT (key) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [key, expiresAt.toISOString()],
  );
  const count = Number(rows[0]?.count);
  if (!Number.isInteger(count) || count < 1) throw new Error('The rate limit counter did not answer.');
  return count;
}

/**
 * Counts one generation for a client and for the day, and says whether it may go ahead. The client is
 * counted first, so one noisy client cannot burn the shared daily cap. A cap of 0 refuses everything
 * and touches no counter.
 *
 * @param db Database.
 * @param options `clientHash` from `clientHash()`, the time, and `GENERATE_DAILY_CAP`.
 * @throws When the database fails. Treat that as a refusal.
 */
export async function checkGenerate(
  db: Db,
  options: { readonly clientHash: string; readonly now: Date; readonly dailyCap: number },
): Promise<RateDecision> {
  const day = dayWindow(options.now);
  if (options.dailyCap <= 0) return { allowed: false, scope: 'day', retryAfterSeconds: day.retryAfterSeconds };

  const hour = hourWindow(options.now);
  const clientCount = await increment(db, `gen:${options.clientHash}:${hour.label}`, hour.expiresAt);
  if (clientCount > GENERATE_PER_HOUR) return { allowed: false, scope: 'client', retryAfterSeconds: hour.retryAfterSeconds };

  const dayCount = await increment(db, `day:${day.label}`, day.expiresAt);
  if (dayCount > options.dailyCap) return { allowed: false, scope: 'day', retryAfterSeconds: day.retryAfterSeconds };
  return { allowed: true };
}

/**
 * Counts one save for a client and says whether it may go ahead.
 *
 * @param db Database.
 * @param options `clientHash` and the time.
 * @throws When the database fails. Treat that as a refusal.
 */
export async function checkSave(db: Db, options: { readonly clientHash: string; readonly now: Date }): Promise<RateDecision> {
  const hour = hourWindow(options.now);
  const count = await increment(db, `save:${options.clientHash}:${hour.label}`, hour.expiresAt);
  if (count > SAVE_PER_HOUR) return { allowed: false, scope: 'client', retryAfterSeconds: hour.retryAfterSeconds };
  return { allowed: true };
}

/** Voice requests allowed per client per hour. A cached clip counts too, so a classroom behind one address has room. */
export const TTS_PER_HOUR = 120;

/**
 * Counts one voice request for a client and says whether it may go ahead.
 *
 * @param db Database.
 * @param options `clientHash` and the time.
 * @throws When the database fails. Treat that as a refusal.
 */
export async function checkTts(db: Db, options: { readonly clientHash: string; readonly now: Date }): Promise<RateDecision> {
  const hour = hourWindow(options.now);
  const count = await increment(db, `tts:${options.clientHash}:${hour.label}`, hour.expiresAt);
  if (count > TTS_PER_HOUR) return { allowed: false, scope: 'client', retryAfterSeconds: hour.retryAfterSeconds };
  return { allowed: true };
}

/**
 * Reserves characters of the daily voice budget, before ElevenLabs is called. The characters stay counted
 * if the call then fails, which errs on the side of spending less. A cap of 0 refuses everything and touches
 * no counter.
 *
 * @param db Database.
 * @param options Characters to send, the time, and `TTS_DAILY_CHAR_CAP`.
 * @throws When the database fails. Treat that as a refusal.
 */
export async function reserveTtsChars(
  db: Db,
  options: { readonly chars: number; readonly now: Date; readonly dailyCharCap: number },
): Promise<RateDecision> {
  const day = dayWindow(options.now);
  if (options.dailyCharCap <= 0) return { allowed: false, scope: 'day', retryAfterSeconds: day.retryAfterSeconds };
  const rows = await db.query(
    `INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, $3::integer, $2::timestamptz)
     ON CONFLICT (key) DO UPDATE SET count = rate_limits.count + $3::integer
     RETURNING count`,
    [`ttschars:${day.label}`, day.expiresAt.toISOString(), options.chars],
  );
  const total = Number(rows[0]?.count);
  if (!Number.isInteger(total) || total < 1) throw new Error('The rate limit counter did not answer.');
  if (total > options.dailyCharCap) return { allowed: false, scope: 'day', retryAfterSeconds: day.retryAfterSeconds };
  return { allowed: true };
}

/**
 * Deletes counters that can no longer matter. Call it now and then, for example once per generation.
 *
 * @param db Database.
 * @param now The current time.
 */
export async function purgeExpired(db: Db, now: Date): Promise<void> {
  await db.query('DELETE FROM rate_limits WHERE expires_at < $1::timestamptz', [now.toISOString()]);
}
