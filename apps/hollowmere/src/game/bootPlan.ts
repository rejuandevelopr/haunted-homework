// Pure: decides what the page does after it tried to load the pack in the URL. boot.ts only carries it out.
import type { QuestionPack } from '@hlk/kit';
import type { BundledName } from '../content/bundledNames';
import { packFailureNotice } from '../rules/packNotice';
import type { PackRequest } from '../rules/packRequest';
import type { PackLoadResult } from './packLoader';

/** What `boot.ts` tells the game about the pack it loaded. */
export interface StartOptions {
  /** The bundled lesson that was loaded, marked in the lesson picker. Leave out for a lesson from the API. */
  readonly bundledName?: BundledName;
  /** The id of a pack loaded from the API. It goes along to the Séance Tutor. */
  readonly remotePackId?: string;
  /** Opens the lesson picker with this line when the title shows (a shared lesson that could not be loaded). */
  readonly pickerNotice?: string;
}

export type BootPlan =
  /** Start the game with this pack. */
  | { readonly action: 'start'; readonly pack: QuestionPack; readonly options: StartOptions }
  /** A shared lesson failed: start the demo lesson with the picker open. `details` are for the console only. */
  | { readonly action: 'fallback'; readonly options: StartOptions; readonly details: readonly string[] }
  /** A bundled pack is broken: show the error screen. */
  | { readonly action: 'error'; readonly messages: readonly string[] };

/**
 * @param request What the URL asked for.
 * @param result What loading it gave.
 */
export function planBoot(request: PackRequest, result: PackLoadResult): BootPlan {
  if (result.ok) {
    const options: StartOptions =
      request.kind === 'bundled'
        ? { bundledName: request.name }
        : request.kind === 'remote' && result.packId !== null
          ? { remotePackId: result.packId }
          : { bundledName: 'showcase-fractions' };
    return { action: 'start', pack: result.pack, options };
  }
  if (request.kind === 'remote' || request.kind === 'badId') {
    return {
      action: 'fallback',
      options: { bundledName: 'showcase-fractions', pickerNotice: packFailureNotice(result.reason) },
      details: [`reason: ${result.reason}`, ...result.messages],
    };
  }
  return { action: 'error', messages: result.messages };
}
