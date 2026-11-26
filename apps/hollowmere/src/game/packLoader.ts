// The pack loader now lives in the kit (shared with the Séance Tutor). This wrapper only adds the
// API address of this app and keeps the old import path and signature.
import { loadPack as loadKitPack, type PackLoadResult, type PackRequest } from '@hlk/kit';

export { MAX_PACK_BYTES, PACK_TIMEOUT_MS } from '@hlk/kit';
export type { PackLoadFailure, PackLoadResult } from '@hlk/kit';

/**
 * Loads the pack for a request with the kit loader.
 *
 * @param request From `resolvePackRequest`.
 * @param fetchFn The fetch to use. Tests pass a mock.
 */
export function loadPack(
  request: PackRequest,
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
): Promise<PackLoadResult> {
  return loadKitPack(request, { apiBase: String(import.meta.env.VITE_API_BASE ?? '/api'), fetchFn });
}
