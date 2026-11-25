// Names of the packs that ship inside the app. Plain data with no JSON import, so pure rules
// (pack request resolution) can use it without pulling the packs into their module graph.

/** Names of the bundled packs, in the order the lesson picker lists them. A name is the pack file name without `.json`. */
export const BUNDLED_NAMES = ['showcase-fractions', 'solar-system', 'ancient-egypt'] as const;

/** A name from `BUNDLED_NAMES`. */
export type BundledName = (typeof BUNDLED_NAMES)[number];

/**
 * True when `value` is the name of a bundled pack. Pack ids made by the API never contain a hyphen,
 * so no saved pack can share a name with a bundled one.
 *
 * @param value Any text, for example the `pack` query parameter.
 */
export function isBundledName(value: string): value is BundledName {
  return (BUNDLED_NAMES as readonly string[]).includes(value);
}
