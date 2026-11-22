// Pure: Crypt station routing (design 3.6, requirements 15.2 to 15.6). Event time, immutable.
// No DOM, no three.js. The game owns one CryptState per run and swaps it for the value these functions return.
import type { QuestionType } from '@hlk/kit';

export type StationId = 'orderDoor' | 'matchDoor' | 'numericAltar';

/** The three puzzle stations in the order the player walks past them. */
export const CRYPT_PATH: readonly StationId[] = ['orderDoor', 'matchDoor', 'numericAltar'];

/** The question type each station is built for. */
export const STATION_TYPE: Readonly<Record<StationId, QuestionType>> = {
  orderDoor: 'order',
  matchDoor: 'match',
  numericAltar: 'numeric',
};

/** Stations open at least this many exit the Crypt (requirement 15.6). */
export const STATIONS_TO_EXIT = 2;

export interface CryptState {
  readonly open: Readonly<Record<StationId, boolean>>;
}

/** A fresh Crypt: every station closed (requirement 15.2). */
export function createCrypt(): CryptState {
  return { open: { orderDoor: false, matchDoor: false, numericAltar: false } };
}

/**
 * The station a question is presented at (requirement 15.3): the closed station of the same type, else the
 * first closed station along CRYPT_PATH. This covers a type whose station is already open and a
 * multipleChoice fallback question. Called only while the exit is closed, so a closed station exists; if
 * every station is open anyway it returns the first station on the path.
 */
export function routeQuestion(s: CryptState, type: QuestionType): StationId {
  for (const id of CRYPT_PATH) {
    if (!s.open[id] && STATION_TYPE[id] === type) return id;
  }
  for (const id of CRYPT_PATH) {
    if (!s.open[id]) return id;
  }
  return CRYPT_PATH[0]!;
}

/**
 * A correct answer at a station opens it (requirement 15.4). A wrong answer leaves the station closed
 * (requirement 15.5) and returns the same state object. Opening an open station changes nothing.
 */
export function applyResult(s: CryptState, station: StationId, correct: boolean): CryptState {
  if (!correct || s.open[station]) return s;
  return { open: { ...s.open, [station]: true } };
}

/** True when at least two stations are open: the exit to the Bell Tower opens (requirement 15.6). */
export function exitOpen(s: CryptState): boolean {
  let count = 0;
  for (const id of CRYPT_PATH) if (s.open[id]) count += 1;
  return count >= STATIONS_TO_EXIT;
}
