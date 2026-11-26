// Pure: which lesson the Séance Tutor plays and where its "Back to Hollowmere" link goes.
import type { PackRequest } from '@hlk/kit';

/** The bundled lesson played when the address has no `?pack`. Science, as planned for this app. */
export const DEFAULT_LESSON = 'solar-system';

/** The address that plays the default lesson again. Used by the "Play the bundled lesson" button. */
export const DEFAULT_LESSON_HREF = `?pack=${DEFAULT_LESSON}`;

/** With no `?pack` this app plays the science lesson, not the fractions showcase that Hollowmere starts with. */
export function lessonRequest(request: PackRequest): PackRequest {
  return request.kind === 'showcase' ? { kind: 'bundled', name: DEFAULT_LESSON } : request;
}

/** The address of Hollowmere with the same lesson. Hollowmere is at the root of this site. */
export function hollowmereHref(request: PackRequest): string {
  if (request.kind === 'remote') return `/?pack=${encodeURIComponent(request.id)}`;
  if (request.kind === 'bundled') return `/?pack=${request.name}`;
  return '/';
}
