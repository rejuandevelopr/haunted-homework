import { el, uid, type View } from './dom';
import type { StudioFailure } from './failures';

/** The one status line shown while the lesson is being written. It is the truth: the API is one request. */
export const GENERATING_STATUS = 'Writing questions';

/** What a waiting screen says. */
export interface WaitingText {
  readonly title: string;
  readonly status: string;
  readonly note: string;
}

/**
 * A waiting screen: three candles that light one by one, and one honest status line. The API is a single
 * request with no progress to report, so there are no made up steps.
 */
function showWaiting(parent: HTMLElement, text: WaitingText): View {
  const titleId = uid('st-wait-title');
  const panel = el('section', 'st-panel st-center');
  panel.setAttribute('aria-labelledby', titleId);
  const title = el('h2', 'st-panel-title', text.title);
  title.id = titleId;

  const candles = el('div', 'st-candles');
  candles.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i += 1) {
    const candle = el('div', 'st-candle');
    candle.style.setProperty('--st-delay', `${i * 0.9}s`);
    candle.append(el('div', 'st-flame'), el('div', 'st-wax'));
    candles.append(candle);
  }

  const status = el('p', 'st-status', text.status);
  status.setAttribute('role', 'status');
  panel.append(title, candles, status, el('p', 'st-note', text.note));
  parent.append(panel);
  return { root: panel, dispose: () => panel.remove() };
}

/** The screen while the lesson is being written. */
export function showGenerating(parent: HTMLElement): View {
  return showWaiting(parent, {
    title: 'Summoning the questions',
    status: `${GENERATING_STATUS}...`,
    note: 'This usually takes 10 to 30 seconds. Please keep this page open.',
  });
}

/** The status line while the lesson is being saved. */
export const SAVING_STATUS = 'Saving your lesson';

/** The screen while the lesson is being saved. */
export function showSaving(parent: HTMLElement): View {
  return showWaiting(parent, { title: 'Keeping your lesson safe', status: `${SAVING_STATUS}...`, note: 'Just a moment.' });
}

export interface FailureOptions {
  readonly failure: StudioFailure;
  readonly onRetry: () => void;
  readonly onEdit: () => void;
}

/** When something went wrong: one kind sentence, the details folded away, "Try again" and "Change the form". */
export function showFailure(parent: HTMLElement, options: FailureOptions): View & { focus(): void } {
  const titleId = uid('st-fail-title');
  const panel = el('section', 'st-panel st-center');
  panel.setAttribute('aria-labelledby', titleId);
  const title = el('h2', 'st-panel-title', 'The spirits ran into trouble');
  title.id = titleId;
  title.tabIndex = -1;

  const message = el('p', 'st-fail-message', options.failure.message);
  message.setAttribute('role', 'alert');
  panel.append(title, message);

  if (options.failure.details.length > 0) {
    const details = el('details', 'st-details');
    details.append(el('summary', undefined, 'What the spirits found'));
    const list = el('ul', 'st-details-list');
    for (const line of options.failure.details) list.append(el('li', undefined, line));
    details.append(list);
    panel.append(details);
  }

  const actions = el('div', 'st-actions');
  const retry = el('button', 'st-btn st-btn-primary', 'Try again');
  retry.type = 'button';
  retry.addEventListener('click', options.onRetry);
  const edit = el('button', 'st-btn', 'Change the form');
  edit.type = 'button';
  edit.addEventListener('click', options.onEdit);
  actions.append(retry, edit);
  panel.append(actions);

  parent.append(panel);
  return { root: panel, dispose: () => panel.remove(), focus: () => retry.focus() };
}
