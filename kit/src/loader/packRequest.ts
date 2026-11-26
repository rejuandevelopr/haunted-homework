// Pure: decides which pack the page URL asks for. No DOM.
import { isBundledName, type BundledName } from './bundled';

/** A pack id is 1 to 64 letters, digits, underscores or hyphens. */
export const PACK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Which pack the page URL asks for. */
export type PackRequest =
  | { readonly kind: 'showcase' }
  | { readonly kind: 'bundled'; readonly name: BundledName }
  | { readonly kind: 'remote'; readonly id: string }
  | { readonly kind: 'badId'; readonly raw: string };

/**
 * Reads the `pack` query parameter. No parameter means the built in showcase pack.
 * The name of a bundled pack (for example `solar-system`) comes first, because it also fits the id pattern.
 * Any other id is checked here, at the trust boundary, before it is used in a request URL;
 * anything that does not match `PACK_ID_PATTERN` (including an empty value) is `badId`.
 *
 * @param search A query string such as `window.location.search`, with or without the leading `?`.
 */
export function resolvePackRequest(search: string): PackRequest {
  const raw = new URLSearchParams(search).get('pack');
  if (raw === null) return { kind: 'showcase' };
  if (isBundledName(raw)) return { kind: 'bundled', name: raw };
  if (PACK_ID_PATTERN.test(raw)) return { kind: 'remote', id: raw };
  return { kind: 'badId', raw };
}
