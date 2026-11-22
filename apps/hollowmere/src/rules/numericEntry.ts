// Pure: the stone keypad of the rune altar (design 3.11, requirements 9.1, 9.2, 9.8). Event time, immutable.
// No DOM, no three.js.
//
// The keypad accepts digits, "/", ".", space, Backspace and Enter. Typed characters build up `text`, at most
// NUMERIC_MAX_LENGTH of them. Enter submits `text` as it is: the app never trims or rewrites it, so the kit sees
// forms such as "3/4", "1 1/2" and "0.75" exactly as typed and parses them itself. An empty or spaces only text never
// submits. Any text with at least one non space character submits unchanged, so " 1 " is sent with its spaces.
//
// Typing is a puzzle edit, not an answer. Only `numericResponse` produces something for the kit, and only
// after Enter on a text that is not empty or spaces only. The view reads it once, sends it to the kit, and then calls `resetNumericEntry`
// (after a wrong answer, requirement 9.8) or drops the altar state (after a right one).

/** The most characters the keypad holds. */
export const NUMERIC_MAX_LENGTH = 12;

export interface NumericEntry {
  /** What has been typed so far. Holds only digits, "/", ".", and spaces, and is at most NUMERIC_MAX_LENGTH long. */
  readonly text: string;
  /** The text that Enter submitted, unchanged, or `null` when nothing is waiting to be sent. Any later edit clears it. */
  readonly submitted: string | null;
}

/** An empty keypad with nothing submitted. */
export function createNumericEntry(): NumericEntry {
  return { text: '', submitted: null };
}

/** Whether a key press (a `KeyboardEvent.key` value) types a character: a digit, "/", "." or a space. */
export function isNumericChar(key: string): boolean {
  return (key.length === 1 && key >= '0' && key <= '9') || key === '/' || key === '.' || key === ' ';
}

/**
 * Applies one key press.
 * - A digit, "/", "." or space is appended while the text is shorter than NUMERIC_MAX_LENGTH.
 * - "Backspace" removes the last character.
 * - "Enter" submits the text unchanged (no trimming) unless it is empty or spaces only.
 * - Any other key is ignored.
 * Any change to the text clears `submitted`. Returns the same object when nothing changes (a full or empty
 * keypad, an ignored key, Enter on an empty or spaces only text, Enter again after a submit).
 */
export function typeKey(state: NumericEntry, key: string): NumericEntry {
  if (key === 'Enter') {
    if (state.text.trim().length === 0 || state.submitted === state.text) return state;
    return { text: state.text, submitted: state.text };
  }
  if (key === 'Backspace') {
    if (state.text.length === 0) return state;
    return { text: state.text.slice(0, -1), submitted: null };
  }
  if (isNumericChar(key) && state.text.length < NUMERIC_MAX_LENGTH) {
    return { text: state.text + key, submitted: null };
  }
  return state;
}

/** The response for the kit: the submitted text, exactly as typed, or `null` when nothing was submitted. */
export function numericResponse(state: NumericEntry): string | null {
  return state.submitted;
}

/** Clears the keypad, as after a wrong answer (requirement 9.8). Returns the same object when already clear. */
export function resetNumericEntry(state: NumericEntry): NumericEntry {
  return state.text.length === 0 && state.submitted === null ? state : createNumericEntry();
}
