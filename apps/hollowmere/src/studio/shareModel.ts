// Pure: the addresses and the copy step of the share screen. No DOM, so they can be tested.
import { seanceHref } from '../ui/screens/resultsModel';

/** The two places a saved lesson can be played. */
export interface ShareLinks {
  /** The Hollowmere game with this lesson. It is also the link to hand out and to put in the QR code. */
  readonly play: string;
  /** The Séance Tutor with this lesson, or null when `VITE_SEANCE_URL` is not set. */
  readonly seance: string | null;
}

/**
 * @param origin The address of this site, for example `window.location.origin`.
 * @param id The id the API gave the saved lesson.
 * @param seanceUrl `import.meta.env.VITE_SEANCE_URL`. Empty or unset means no Séance button.
 */
export function shareLinks(origin: string, id: string, seanceUrl: string | undefined): ShareLinks {
  const play = new URL('/', origin);
  play.searchParams.set('pack', id);
  // The same rule as the Results screen: a missing or broken address gives no button.
  return { play: play.toString(), seance: seanceHref(seanceUrl, id, origin) };
}

/** The part of the clipboard API the copy step uses. */
export interface ClipboardLike {
  writeText(text: string): Promise<void>;
}

/**
 * Copies text. When the browser refuses (or has no clipboard), the answer is `manual` and the screen shows
 * the link selected, so the teacher can copy it by hand.
 *
 * @param clipboard `navigator.clipboard`, or undefined.
 * @param text What to copy.
 */
export async function tryCopy(clipboard: ClipboardLike | undefined, text: string): Promise<'copied' | 'manual'> {
  if (!clipboard) return 'manual';
  try {
    await clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'manual';
  }
}
