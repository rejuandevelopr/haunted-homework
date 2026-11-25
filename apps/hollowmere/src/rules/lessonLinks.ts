// Pure: the addresses the lesson picker leaves for.
import type { BundledName } from '../content/bundledNames';

/** The Lesson Studio page, in this same app. */
export const STUDIO_PATH = '/studio/';

/**
 * The address of the game with another bundled lesson. Other query parameters stay, the `pack` one is replaced.
 *
 * @param currentHref The page address, for example `window.location.href`.
 * @param name A bundled pack name.
 */
export function lessonHref(currentHref: string, name: BundledName): string {
  const url = new URL(currentHref);
  url.searchParams.set('pack', name);
  return url.toString();
}
