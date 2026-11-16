/**
 * Content filter: rejects words that are not suitable for a 9 year old.
 *
 * Matching is by whole word (case insensitive), so harmless words that merely
 * contain a listed word are never flagged. The list is deliberately short and
 * limited to clearly unsuitable terms, because lessons about history or
 * biology legitimately use words such as "war" or "reproduction".
 */

/** Words that make a pack unsuitable for children. Lower case. */
export const UNSAFE_WORDS: readonly string[] = [
  'fuck',
  'fucking',
  'fucked',
  'shit',
  'bullshit',
  'bitch',
  'asshole',
  'bastard',
  'cunt',
  'porn',
  'porno',
  'pornography',
  'rape',
  'rapist',
  'molest',
  'suicide',
  'self-harm',
  'cocaine',
  'heroin',
  'methamphetamine',
  'gore',
  'gory',
  'decapitate',
  'decapitated',
];

const UNSAFE_SET: ReadonlySet<string> = new Set(UNSAFE_WORDS);

/** A word is letters, optionally joined by single hyphens or apostrophes. */
const WORD_RE = /[a-z]+(?:[-'][a-z]+)*/g;

/**
 * Find unsafe words in a piece of text.
 *
 * @param text Any text from a pack.
 * @returns The distinct unsafe words found (lower case), in order of first appearance. Empty when the text is clean.
 */
export function findUnsafeWords(text: string): string[] {
  if (typeof text !== 'string') return [];
  const found: string[] = [];
  const words = text.toLowerCase().match(WORD_RE) ?? [];
  for (const word of words) {
    if (UNSAFE_SET.has(word) && !found.includes(word)) found.push(word);
  }
  return found;
}
