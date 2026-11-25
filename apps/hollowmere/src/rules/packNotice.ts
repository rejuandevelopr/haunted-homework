// Pure: the one friendly line shown above the lesson picker when a shared lesson could not be loaded.
// The raw reasons and validator messages go to the console only, never to the player.

/** Why a pack could not be loaded. Matches `PackLoadFailure` in game/packLoader.ts. */
export type PackFailureReason = 'network' | 'notFound' | 'tooLarge' | 'notJson' | 'badId' | 'invalid';

/**
 * @param reason What went wrong.
 * @returns One kind sentence that ends by pointing at the picker. Plain text, written with `textContent`.
 */
export function packFailureNotice(reason: PackFailureReason): string {
  switch (reason) {
    case 'notFound':
    case 'badId':
      return "We couldn't find that lesson. The link may be mistyped. Pick another lesson below.";
    case 'network':
      return "The spirits couldn't reach that lesson. Check your connection or try again later. You can play one of these now.";
    case 'tooLarge':
    case 'notJson':
    case 'invalid':
      return "That lesson couldn't be read, so the spirits left it alone. Pick another lesson below.";
  }
}
