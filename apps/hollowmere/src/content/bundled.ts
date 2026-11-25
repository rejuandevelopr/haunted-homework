// The packs that ship inside the app. They are plain JSON and are not trusted more than any other
// pack: `validatePack` runs on them before play, exactly as it does on a pack from the API.
import ancientEgypt from './ancient-egypt.json';
import type { BundledName } from './bundledNames';
import showcaseFractions from './showcase-fractions.json';
import solarSystem from './solar-system.json';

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
