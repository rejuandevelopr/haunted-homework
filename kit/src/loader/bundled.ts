// The packs that ship inside the kit. They are plain JSON and are not trusted more than any other
// pack: `validatePack` runs on them before play, exactly as it does on a pack from the API.
import ancientEgypt from '../content/ancient-egypt.json';
import showcaseFractions from '../content/showcase-fractions.json';
import solarSystem from '../content/solar-system.json';

/** Names of the bundled packs, in the order a lesson picker lists them. A name is the pack file name without `.json`. */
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

const PACKS: Readonly<Record<BundledName, unknown>> = {
  'showcase-fractions': showcaseFractions,
  'solar-system': solarSystem,
  'ancient-egypt': ancientEgypt,
};

/**
 * The raw JSON of a bundled pack. Not validated yet.
 *
 * @param name A name from `BUNDLED_NAMES`.
 */
export function bundledPackJson(name: BundledName): unknown {
  return PACKS[name];
}
