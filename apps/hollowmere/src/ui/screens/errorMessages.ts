/** Most messages the error screen lists before it folds the rest into "and N more". */
export const MAX_LISTED_MESSAGES = 10;

/**
 * Keeps the first `max` messages and adds one line "and N more" when there are more.
 * Pure text in, text out: the caller writes the lines with `textContent`.
 */
export function limitMessages(messages: readonly string[], max: number = MAX_LISTED_MESSAGES): string[] {
  if (messages.length <= max) return [...messages];
  const hidden = messages.length - max;
  return [...messages.slice(0, max), `and ${hidden} more`];
}
