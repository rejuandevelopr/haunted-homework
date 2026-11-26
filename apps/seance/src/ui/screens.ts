// The screens around the séance: title, a message (loading or a friendly failure) and results.
import { NOTHING_TO_REVISE, needsRevision, type LearningReport } from '@hlk/kit';
import { SPIRIT_NAME } from '../spirit/lines';
import { announce, button, el, typeInto } from './dom';

function skippedNote(skipped: number): HTMLElement | null {
  if (skipped <= 0) return null;
  const many = skipped === 1 ? 'puzzle question only plays' : 'puzzle questions only play';
  return el('p', 'sn-note', `${skipped} ${many} in Hollowmere.`);
}

/** The title screen. The caller focuses the "Begin" button. */
export function titleScreen(options: {
  readonly packTitle: string;
  readonly welcome: string;
  readonly skipped: number;
  readonly onBegin: () => void;
}): { readonly root: HTMLElement; readonly begin: HTMLButtonElement } {
  const root = el('main', 'sn-screen sn-title');
  root.append(el('p', 'sn-kicker', 'Haunted Homework'), el('h1', 'sn-logo', 'The Séance Tutor'));
  root.append(el('p', 'sn-lesson', `Tonight's lesson: ${options.packTitle}`));
  root.append(el('p', 'sn-spirit-name', SPIRIT_NAME), el('p', 'sn-welcome', options.welcome));
  const note = skippedNote(options.skipped);
  if (note) root.append(note);
  const begin = button('Begin the séance', options.onBegin);
  root.append(begin);
  return { root, begin };
}

/** A message with an optional button: used while loading and when a lesson cannot be played. */
export function messageScreen(options: {
  readonly heading: string;
  readonly text: string;
  readonly buttonLabel?: string;
  readonly onClick?: () => void;
  readonly linkLabel?: string;
  readonly linkHref?: string;
}): { readonly root: HTMLElement; readonly main: HTMLButtonElement | null } {
  const root = el('main', 'sn-screen sn-message');
  root.append(el('h1', 'sn-heading', options.heading), el('p', 'sn-lesson', options.text));
  let main: HTMLButtonElement | null = null;
  if (options.buttonLabel && options.onClick) {
    main = button(options.buttonLabel, options.onClick);
    root.append(main);
  }
  if (options.linkLabel && options.linkHref) {
    const link = el('a', 'sn-link', options.linkLabel);
    link.href = options.linkHref;
    root.append(link);
  }
  return { root, main };
}

function niceSkill(tag: string): string {
  return tag.replace(/[-_]+/g, ' ');
}

/** The results screen: score, accuracy, longest streak, skills to revise and the text report. */
export function resultsScreen(options: {
  readonly report: LearningReport;
  readonly reportText: string;
  readonly closing: string;
  readonly skipped: number;
  readonly hollowmereHref: string;
  readonly onAgain: () => void;
}): { readonly root: HTMLElement; readonly heading: HTMLElement } {
  const { report } = options;
  const root = el('main', 'sn-screen sn-results');
  const heading = el('h1', 'sn-heading', 'The séance is complete');
  heading.tabIndex = -1;
  root.append(heading);

  const closing = el('p', 'sn-welcome');
  closing.setAttribute('aria-hidden', 'true');
  typeInto(closing, options.closing);
  root.append(closing);

  const percent = Math.round(report.accuracy * 100);
  const stats = el('dl', 'sn-statlist');
  for (const [name, value] of [
    ['Score', String(report.score)],
    ['Accuracy', `${percent}%`],
    ['Longest streak', String(report.longestStreak)],
  ] as const) {
    const box = el('div', 'sn-stat');
    box.append(el('dt', undefined, name), el('dd', undefined, value));
    stats.append(box);
  }
  root.append(stats);

  root.append(el('h2', 'sn-subheading', 'Skills to revise'));
  const weak = report.weakest.filter(needsRevision);
  if (weak.length === 0) {
    root.append(el('p', 'sn-note', NOTHING_TO_REVISE));
  } else {
    const list = el('ul', 'sn-weak');
    for (const skill of weak) {
      list.append(el('li', undefined, `${niceSkill(skill.skillTag)}: ${skill.correct} of ${skill.attempts} right. ${skill.tip}`));
    }
    root.append(list);
  }
  const note = skippedNote(options.skipped);
  if (note) root.append(note);

  const boxLabel = el('label', 'sn-numeric-label', 'Report to share');
  const box = el('textarea', 'sn-report');
  box.id = 'sn-report';
  box.readOnly = true;
  box.rows = 8;
  box.value = options.reportText;
  boxLabel.htmlFor = box.id;
  root.append(boxLabel, box);

  const actions = el('div', 'sn-actions');
  actions.append(
    button('Copy report', () => {
      const clipboard = navigator.clipboard as Clipboard | undefined;
      const fallback = (): void => {
        box.focus();
        box.select();
        announce('Select the text and copy it.');
      };
      if (!clipboard) return fallback();
      clipboard.writeText(options.reportText).then(() => announce('Report copied.'), fallback);
    }),
    button('Play again', options.onAgain),
  );
  const back = el('a', 'sn-button sn-button--quiet', 'Back to Hollowmere');
  back.href = options.hollowmereHref;
  actions.append(back);
  root.append(actions);

  announce(`The séance is complete. Score ${report.score}. Accuracy ${percent} percent.`);
  return { root, heading };
}
