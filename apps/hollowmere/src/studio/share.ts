import { el, uid, type View } from './dom';
import { qrMatrix, qrPathData, QUIET_ZONE } from './qr';
import { tryCopy, type ClipboardLike, type ShareLinks } from './shareModel';

export interface ShareOptions {
  /** The lesson title and how many questions it has, for the line under the heading. */
  readonly title: string;
  readonly questionCount: number;
  readonly links: ShareLinks;
  /** `navigator.clipboard`. Tests and old browsers pass undefined. */
  readonly clipboard: ClipboardLike | undefined;
  readonly onStartOver: () => void;
}

export interface ShareView extends View {
  /** Puts the keyboard focus on "Play now". */
  focus(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The QR code as an SVG with one path, drawn with DOM calls (no markup string). */
function qrSvg(text: string, label: string): SVGSVGElement {
  const matrix = qrMatrix(text);
  const size = matrix.length + 2 * QUIET_ZONE;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'st-qr-svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const background = document.createElementNS(SVG_NS, 'rect');
  background.setAttribute('width', String(size));
  background.setAttribute('height', String(size));
  background.setAttribute('class', 'st-qr-light');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', qrPathData(matrix));
  path.setAttribute('class', 'st-qr-dark');
  svg.append(background, path);
  return svg;
}

/**
 * The share screen after Save: "Play now", the Séance Tutor button when it is set up, the link with a
 * "Copy link" button, and the QR code for a classroom. If copying is refused, the link is selected and the
 * screen says so, so it can be copied by hand.
 */
export function showShare(parent: HTMLElement, options: ShareOptions): ShareView {
  const titleId = uid('st-share-title');
  const panel = el('section', 'st-panel st-share');
  panel.setAttribute('aria-labelledby', titleId);
  const title = el('h2', 'st-panel-title', 'Your lesson is ready');
  title.id = titleId;
  const subtitle = el('p', 'st-share-lesson', `${options.title}, ${options.questionCount} questions`);

  const play = el('a', 'st-btn st-btn-primary st-btn-big', 'Play now');
  play.href = options.links.play;

  const actions = el('div', 'st-share-actions');
  actions.append(play);
  if (options.links.seance !== null) {
    const seance = el('a', 'st-btn st-btn-wide', 'Play in Séance Tutor');
    seance.href = options.links.seance;
    actions.append(seance);
  }

  const linkId = uid('st-share-link');
  const linkLabel = el('label', 'st-label', 'Link to share');
  linkLabel.htmlFor = linkId;
  const link = el('input', 'st-input st-link-input');
  link.id = linkId;
  link.type = 'text';
  link.readOnly = true;
  link.value = options.links.play;
  const copy = el('button', 'st-btn', 'Copy link');
  copy.type = 'button';
  const copyStatus = el('p', 'st-copy-status');
  copyStatus.setAttribute('role', 'status');
  const linkRow = el('div', 'st-link-row');
  linkRow.append(link, copy);
  const linkBox = el('div', 'st-field');
  linkBox.append(linkLabel, linkRow, copyStatus);
  actions.append(linkBox);

  copy.addEventListener('click', () => {
    void tryCopy(options.clipboard, options.links.play).then((result) => {
      if (result === 'copied') {
        copyStatus.textContent = 'Link copied.';
      } else {
        // Copying was refused: select the link, so Ctrl+C (or Cmd+C) copies it.
        link.focus();
        link.select();
        copyStatus.textContent = 'Your browser did not allow copying. The link is selected: press Ctrl+C to copy it.';
      }
    });
  });
  // Selecting the whole link on focus makes copying by hand quick.
  link.addEventListener('focus', () => link.select());

  const qr = el('figure', 'st-qr');
  qr.append(qrSvg(options.links.play, 'QR code for the lesson link'), el('figcaption', 'st-qr-caption', 'Scan to play in class'));

  const grid = el('div', 'st-share-grid');
  grid.append(actions, qr);

  const again = el('button', 'st-btn st-btn-quiet st-start-over', 'Make another lesson');
  again.type = 'button';
  again.addEventListener('click', options.onStartOver);

  panel.append(title, subtitle, grid, again);
  parent.append(panel);
  return { root: panel, dispose: () => panel.remove(), focus: () => play.focus() };
}
