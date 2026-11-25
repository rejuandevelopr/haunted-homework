import { answerMarker, isPlainHttpsUrl, validatePack, type AnswerMarker, type Question, type QuestionPack } from '@hlk/kit';
import { difficultyLabel, difficultySummary, numericAnswerText, typeLabel } from './cardLabels';
import { el, uid, type View } from './dom';
import { deleteBlockedReason, SAVE_LABEL } from './studioModel';

export interface PreviewOptions {
  readonly pack: QuestionPack;
  /** A line to announce, for example why a question could not be deleted. */
  readonly notice: string | null;
  readonly onDelete: (questionId: string) => void;
  readonly onSave: () => void;
  readonly onBack: () => void;
}

export interface PreviewView extends View {
  /** Moves the focus to a card (by position), or to the page heading when there is none. */
  focusCard(index: number): void;
  /** The `<aside>` next to the cards, with the summary, Save and "Back to the form". */
  readonly aside: HTMLElement;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A small shape, so the correct answer is not marked by color alone. Decorative: the text says "Correct answer". */
function markerSvg(shape: AnswerMarker): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', 'st-marker');
  svg.setAttribute('aria-hidden', 'true');
  const draw = (tag: string, attributes: Record<string, string>): void => {
    const shapeElement = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) shapeElement.setAttribute(name, value);
    svg.append(shapeElement);
  };
  if (shape === 'circle') draw('circle', { cx: '10', cy: '10', r: '7' });
  else if (shape === 'square') draw('rect', { x: '3', y: '3', width: '14', height: '14' });
  else if (shape === 'triangle') draw('polygon', { points: '10,2 18,17 2,17' });
  else draw('polygon', { points: '10,1 19,10 10,19 1,10' });
  return svg;
}

function correctTag(): HTMLSpanElement {
  return el('span', 'st-correct-tag', '\u2713 Correct answer');
}

function answerBody(question: Question): HTMLElement {
  switch (question.type) {
    case 'multipleChoice': {
      const wrapper = el('div', 'st-mc');
      const list = el('ul', 'st-options');
      const reasons = el('ul', 'st-reasons-list');
      question.options.forEach((option, index) => {
        const item = el('li', 'st-option');
        const isCorrect = index === question.correctIndex;
        if (isCorrect) item.classList.add('st-option-correct');
        const line = el('div', 'st-option-line');
        line.append(markerSvg(answerMarker(index)), el('span', 'st-option-text', option));
        if (isCorrect) line.append(correctTag());
        item.append(line);
        list.append(item);
        const reason = question.distractorReasons[String(index)];
        if (!isCorrect && reason) reasons.append(el('li', 'st-reason', `${option}: ${reason}`));
      });
      wrapper.append(list);
      // The reasons for the wrong answers are for the teacher's review. They are folded away to keep each card short.
      if (reasons.childElementCount > 0) {
        const details = el('details', 'st-reasons');
        details.append(el('summary', undefined, 'Why the other answers are wrong'), reasons);
        wrapper.append(details);
      }
      return wrapper;
    }
    case 'numeric': {
      const line = el('p', 'st-answer');
      line.append(correctTag(), el('span', 'st-answer-value', numericAnswerText(question)));
      return line;
    }
    case 'order': {
      const wrapper = el('div', 'st-order-wrap');
      wrapper.append(el('p', 'st-sub', 'Correct order'));
      const list = el('ol', 'st-order');
      for (const index of question.correctOrder) list.append(el('li', 'st-order-item', question.items[index] ?? ''));
      wrapper.append(list);
      return wrapper;
    }
    case 'match': {
      const wrapper = el('div', 'st-pairs-wrap');
      wrapper.append(el('p', 'st-sub', 'Correct pairs'));
      const list = el('ul', 'st-pairs');
      for (const pair of question.pairs) {
        const item = el('li', 'st-pair');
        item.append(el('span', 'st-pair-side', pair.left), el('span', 'st-pair-link', 'goes with'), el('span', 'st-pair-side', pair.right));
        list.append(item);
      }
      wrapper.append(list);
      return wrapper;
    }
  }
}

function sourceItem(source: QuestionPack['sources'][number]): HTMLLIElement {
  const item = el('li', 'st-source');
  // Only a plain https address becomes a link, whatever a pack contains.
  if (isPlainHttpsUrl(source.url)) {
    const link = el('a', 'st-link', source.title);
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    item.append(link);
  } else {
    item.append(el('span', undefined, source.title));
  }
  item.append(el('span', 'st-source-license', ` (${source.license})`));
  return item;
}

/**
 * The review screen: one card per question with its type, difficulty, answer, explanation and a "Validated"
 * badge, a delete button on each card, the sources at the bottom, and a summary next to the cards.
 */
export function showPreview(parent: HTMLElement, options: PreviewOptions): PreviewView {
  const { pack } = options;
  const layout = el('div', 'st-review');

  const main = el('section', 'st-cards');
  const headingId = uid('st-cards-title');
  main.setAttribute('aria-labelledby', headingId);
  const heading = el('h2', 'st-page-title', 'Question Cards');
  heading.id = headingId;
  heading.tabIndex = -1;
  main.append(heading);

  const cards: HTMLElement[] = [];
  pack.questions.forEach((question, index) => {
    const card = el('article', 'st-card');
    const titleId = uid('st-card-title');
    card.setAttribute('aria-labelledby', titleId);
    const title = el('h3', 'st-card-title', `Question ${index + 1}`);
    title.id = titleId;
    title.tabIndex = -1;

    const foot = el('div', 'st-card-foot');
    const level = el('span', 'st-badge st-badge-level', difficultyLabel(question));
    level.dataset.level = String(question.difficulty);
    const valid = el('span', 'st-badge st-badge-valid', '\u2713 Validated');

    const reason = deleteBlockedReason(pack, question.id);
    const remove = el('button', 'st-btn st-btn-quiet st-delete', 'Delete');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Delete question ${index + 1}`);
    remove.dataset.questionId = question.id;
    if (reason !== null) {
      // aria-disabled keeps the button reachable, so the reason can be read.
      const reasonId = uid('st-why');
      const why = el('span', 'st-visually-hidden', reason);
      why.id = reasonId;
      remove.setAttribute('aria-disabled', 'true');
      remove.setAttribute('aria-describedby', reasonId);
      remove.title = reason;
      foot.append(why);
    }
    // A blocked delete still goes to the model, which refuses it and sets the notice that is announced.
    remove.addEventListener('click', () => options.onDelete(question.id));

    foot.append(el('span', 'st-badge st-badge-type', typeLabel(question.type)), level, valid, remove);
    const explanation = el('p', 'st-explanation');
    explanation.append(el('strong', undefined, 'Explanation: '), document.createTextNode(question.explanation));
    card.append(title, el('p', 'st-prompt', question.prompt), answerBody(question), explanation, foot);
    cards.push(card);
    main.append(card);
  });

  const sources = el('section', 'st-sources');
  sources.append(el('h3', 'st-sources-title', 'Sources'));
  const sourceList = el('ul', 'st-source-list');
  for (const source of pack.sources) sourceList.append(sourceItem(source));
  sources.append(sourceList);
  main.append(sources);

  const aside = el('aside', 'st-aside');
  aside.setAttribute('aria-label', 'Your lesson');
  const summary = el('section', 'st-panel st-summary');
  summary.append(
    el('h2', 'st-panel-title st-panel-title-small', pack.title),
    el('p', 'st-summary-line', `${pack.questions.length} questions`),
    el('p', 'st-summary-line', difficultySummary(pack)),
    el('p', 'st-summary-ok', '\u2713 Every question passed the fairness check'),
  );
  const notice = el('p', 'st-notice');
  notice.setAttribute('role', 'status');
  notice.textContent = options.notice ?? '';
  // Save is only active for a lesson the kit validator accepts. Deleting keeps the lesson valid, so this is a guard.
  const savable = validatePack(pack).ok;
  const save = el('button', 'st-btn st-btn-primary st-save', SAVE_LABEL);
  save.type = 'button';
  if (!savable) save.setAttribute('aria-disabled', 'true');
  save.addEventListener('click', () => {
    if (savable) options.onSave();
  });
  const back = el('button', 'st-btn', 'Back to the form');
  back.type = 'button';
  back.addEventListener('click', options.onBack);
  summary.append(notice, save, back);
  aside.append(summary);

  layout.append(main, aside);
  parent.append(layout);
  return {
    root: layout,
    aside,
    dispose: () => layout.remove(),
    focusCard: (index) => {
      const target = cards[Math.min(Math.max(index, 0), cards.length - 1)]?.querySelector<HTMLElement>('.st-card-title') ?? heading;
      target.focus();
    },
  };
}
