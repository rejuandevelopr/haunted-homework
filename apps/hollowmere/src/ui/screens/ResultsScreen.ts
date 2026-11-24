import { copyReport, type ClipboardLike, type ResultsModel } from './resultsModel';
import { createPlankButton, createScreenRoot, focusFirst } from './screenDom';

export interface ResultsScreenOptions {
  readonly model: ResultsModel;
  /** The text "Share report" copies: `reportToText(report)`. Shown in a selectable box without a clipboard. */
  readonly reportText: string;
  readonly onPlayAgain: () => void;
  /** Goes to the Séance Tutor. Only called when the model has the "Try Séance Tutor" button. */
  readonly onSeance: (href: string) => void;
  /** The clipboard to copy to. Defaults to `navigator.clipboard`, which is missing in some browsers and contexts. */
  readonly clipboard?: ClipboardLike | null;
}

export interface ResultsScreen {
  readonly root: HTMLElement;
  dispose(): void;
}

/** Shown after "Share report" copied the text. */
export const REPORT_COPIED = 'Report copied';

/** Shown above the text box when the clipboard did not take the text. */
export const REPORT_COPY_BY_HAND = 'Copy the report from the box below.';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STAR_POINTS = '50,6 62,36 94,38 69,58 78,90 50,72 22,90 31,58 6,38 38,36';

/** The glyph in front of a skill, so the status is never only a color. */
const STATUS_GLYPHS: Readonly<Record<string, string>> = {
  mastered: '\u2713',
  practising: '~',
  'needs help': '!',
};

function textElement(tag: 'p' | 'span' | 'h3' | 'li', className: string, text: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function starIcon(filled: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', filled ? 'hlk-star hlk-star-on' : 'hlk-star hlk-star-off');
  svg.setAttribute('aria-hidden', 'true');
  const polygon = document.createElementNS(SVG_NS, 'polygon');
  polygon.setAttribute('points', STAR_POINTS);
  svg.append(polygon);
  return svg;
}

function statBox(label: string, value: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'hlk-stat';
  box.append(textElement('span', 'hlk-stat-label', label), textElement('span', 'hlk-stat-value', value));
  return box;
}

/**
 * The results screen (requirement 18, docs/concept/results.jpg): a parchment with the stars on a ribbon,
 * score, accuracy and longest streak, every skill with its status, the revision tips, and the wooden buttons.
 * All report text is written with `textContent`, so pack text never runs as markup.
 */
export function showResultsScreen(parent: HTMLElement, options: ResultsScreenOptions): ResultsScreen {
  const { model } = options;
  const root = createScreenRoot('hlk-screen-results');

  const panel = document.createElement('section');
  panel.className = 'hlk-panel hlk-results-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'hlk-results-title');

  const title = document.createElement('h2');
  title.id = 'hlk-results-title';
  title.className = 'hlk-panel-title';
  title.textContent = 'Night Watch Report';

  const ribbon = document.createElement('div');
  ribbon.className = 'hlk-ribbon';
  ribbon.setAttribute('role', 'img');
  ribbon.setAttribute('aria-label', `${model.stars} of 3 stars`);
  for (let i = 1; i <= 3; i++) ribbon.append(starIcon(i <= model.stars));

  const stats = document.createElement('div');
  stats.className = 'hlk-stats';
  stats.append(
    statBox('Score', model.score),
    statBox('Accuracy', `${model.accuracyPercent}%`),
    statBox('Longest streak', String(model.longestStreak)),
  );

  const skills = document.createElement('div');
  skills.className = 'hlk-skills';
  skills.append(textElement('h3', 'hlk-skills-heading', 'Skills targeted'));
  const skillList = document.createElement('ul');
  skillList.className = 'hlk-skill-list';
  for (const skill of model.skills) {
    const row = document.createElement('li');
    row.className = 'hlk-skill-row';
    const glyph = textElement('span', 'hlk-skill-glyph', STATUS_GLYPHS[skill.status] ?? '');
    glyph.setAttribute('aria-hidden', 'true');
    const status = textElement('span', 'hlk-pill', skill.label);
    status.dataset.status = skill.status.replace(' ', '-');
    row.append(glyph, textElement('span', 'hlk-skill-name', skill.skillTag), status);
    skillList.append(row);
  }
  if (model.skills.length === 0) skillList.append(textElement('li', 'hlk-skill-empty', 'No questions were answered.'));
  skills.append(skillList);

  panel.append(title, ribbon, stats, skills);

  const revise = document.createElement('div');
  revise.className = 'hlk-skills hlk-revise';
  revise.append(textElement('h3', 'hlk-skills-heading', 'Skills to revise'));
  if (model.nothingToRevise !== null) {
    revise.append(textElement('p', 'hlk-skill-empty hlk-revise-none', model.nothingToRevise));
  } else {
    const tips = document.createElement('ul');
    tips.className = 'hlk-tip-list';
    for (const weak of model.weakest) tips.append(textElement('li', 'hlk-tip', weak.tip));
    revise.append(tips);
  }
  panel.append(revise);

  // The share status is announced to screen readers. The text box only exists when the clipboard failed.
  const status = document.createElement('p');
  status.className = 'hlk-hint hlk-results-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const manual = document.createElement('div');
  manual.className = 'hlk-results-manual';

  const share = (): void => {
    // Read at the click: a browser may have no clipboard at all (insecure page, old browser).
    const clipboard = options.clipboard === undefined ? (navigator.clipboard as ClipboardLike | undefined) : options.clipboard;
    void copyReport(options.reportText, clipboard).then((copied) => {
      if (copied) {
        manual.replaceChildren();
        status.textContent = REPORT_COPIED;
        return;
      }
      status.textContent = REPORT_COPY_BY_HAND;
      const box = document.createElement('textarea');
      box.className = 'hlk-report-text';
      box.readOnly = true;
      box.rows = 6;
      box.value = options.reportText;
      box.setAttribute('aria-label', 'Report text');
      manual.replaceChildren(box);
      box.focus();
      box.select();
    });
  };

  const actions = document.createElement('div');
  actions.className = 'hlk-results-actions';
  for (const button of model.buttons) {
    switch (button.id) {
      case 'playAgain': {
        const play = createPlankButton(button.label, options.onPlayAgain);
        play.classList.add('hlk-plank-big');
        actions.append(play);
        break;
      }
      case 'share':
        actions.append(createPlankButton(button.label, share, false));
        break;
      case 'seance': {
        const href = model.seanceHref;
        if (href !== null) actions.append(createPlankButton(button.label, () => options.onSeance(href), false));
        break;
      }
    }
  }

  root.append(panel, actions, status, manual);
  parent.appendChild(root);
  focusFirst(root);
  return { root, dispose: () => root.remove() };
}
