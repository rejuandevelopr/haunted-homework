// The séance screen: question, spirit board, planchette, candles and the feedback after an answer.
// `createPlayView` builds the screen once. `update(state)` redraws it from a `FlowState` and never changes the state.
import { answerMarker, type Question } from '@hlk/kit';
import { CENTER, isBoardKey, optionPositions, planchetteTarget, type Point } from '../board/boardModel';
import type { FlowState } from '../game/flow';
import { SPIRIT_NAME } from '../spirit/lines';
import { announce, button, el, typeInto } from './dom';

/** How long the hint shows before the explanation card opens by itself, in milliseconds. */
const HINT_MS = 1800;

/** What the player can do. `main.ts` turns these into flow steps. */
export interface PlayHooks {
  /** A click, tap or Enter on option `index`. */
  readonly choose: (index: number) => void;
  /** The numeric form was sent with this text. */
  readonly numeric: (text: string) => void;
  /** Option `index` got focus (Tab or click): the planchette follows. */
  readonly focusOption: (index: number) => void;
  /** An arrow key was pressed on the board. */
  readonly arrow: (key: string) => void;
  /** The player asked to go on (Next, Show me why, Continue). */
  readonly advance: () => void;
}

/** The screen. */
export interface PlayView {
  readonly root: HTMLElement;
  update(state: FlowState): void;
  dispose(): void;
}

const BOARD_ART = `
<svg class="sn-art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <rect class="a-board" x="1.5" y="1.5" width="97" height="97" rx="9" />
  <ellipse class="a-ring" cx="50" cy="50" rx="42" ry="40" />
  <ellipse class="a-ring a-ring-in" cx="50" cy="50" rx="17" ry="16" />
  <circle class="a-sun" cx="9" cy="9" r="3.2" />
  <path class="a-moon" d="M91 6.2a3.6 3.6 0 1 0 3.6 5.4a4.6 4.6 0 0 1-3.6-5.4z" />
  <circle class="a-star" cx="9" cy="91" r="1" /><circle class="a-star" cx="14" cy="94" r="0.8" />
  <circle class="a-star" cx="91" cy="92" r="1" /><circle class="a-star" cx="86" cy="95" r="0.8" />
</svg>`;

/** How bright the candles burn: a base glow that grows a little with each right answer in a row. */
function glowFor(streak: number): number {
  return Math.min(1, 0.35 + streak * 0.15);
}

function questionOf(state: FlowState): Question | null {
  const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
  return feedback && state.answered ? state.answered.question : (state.session.current?.question ?? null);
}

/** Builds the séance screen into `root`. */
export function createPlayView(root: HTMLElement, hooks: PlayHooks): PlayView {
  root.replaceChildren();
  root.classList.add('sn-play');

  // Top: the spirit with its line, three candles, the question number and the score.
  const top = el('header', 'sn-top');
  const spirit = el('div', 'sn-spirit');
  spirit.append(el('p', 'sn-spirit-name', SPIRIT_NAME));
  const bubble = el('p', 'sn-bubble');
  bubble.setAttribute('aria-hidden', 'true');
  spirit.append(bubble);
  const candles = el('div', 'sn-candles');
  candles.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i += 1) {
    const candle = el('span', 'sn-candle');
    candle.append(el('span', 'sn-flame'), el('span', 'sn-wax'));
    candles.append(candle);
  }
  const stats = el('p', 'sn-stats');
  top.append(spirit, candles, stats);

  // The question on parchment.
  const questionCard = el('section', 'sn-question');
  const heading = el('h2', 'sn-question-text');
  heading.id = 'sn-question-text';
  questionCard.append(heading);

  // The board: options are real buttons placed at the model positions, the planchette glides between them.
  const board = el('div', 'sn-board');
  board.setAttribute('role', 'group');
  board.setAttribute('aria-labelledby', 'sn-question-text');
  board.insertAdjacentHTML('afterbegin', BOARD_ART);
  const planchette = el('div', 'sn-planchette');
  planchette.setAttribute('aria-hidden', 'true');
  const optionHost = el('div', 'sn-options');
  board.append(planchette, optionHost);

  // Numeric questions: a text field below the board.
  const form = el('form', 'sn-numeric');
  const label = el('label', 'sn-numeric-label', 'Spell the answer (fractions like 3/4 are fine)');
  const input = el('input', 'sn-input');
  input.type = 'text';
  input.id = 'sn-numeric-input';
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.enterKeyHint = 'done';
  label.htmlFor = input.id;
  const spell = el('button', 'sn-button', 'Spell it');
  spell.type = 'submit';
  form.append(label, input, spell);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    hooks.numeric(input.value);
  });

  const feedbackHost = el('div', 'sn-feedback');
  root.append(top, questionCard, board, form, feedbackHost);

  let buttons: HTMLButtonElement[] = [];
  let positions: readonly Point[] = [];
  let shownKey = '';
  let shownPhase = '';
  let lastLine: string | null = null;
  let stopTyping: () => void = () => undefined;
  let hintTimer = 0;

  board.addEventListener('keydown', (event) => {
    if (isBoardKey(event.key)) {
      event.preventDefault();
      hooks.arrow(event.key);
    }
  });

  function buildQuestion(question: Question): void {
    heading.textContent = question.prompt;
    optionHost.replaceChildren();
    buttons = [];
    positions = [];
    const numeric = question.type === 'numeric';
    form.hidden = !numeric;
    board.classList.toggle('is-numeric', numeric);
    if (numeric) {
      input.value = '';
      return;
    }
    if (question.type !== 'multipleChoice') return;
    positions = optionPositions(question.options.length);
    question.options.forEach((text, index) => {
      const b = el('button', 'sn-option');
      b.type = 'button';
      b.dataset.index = String(index);
      const marker = el('span', `sn-marker sn-marker--${answerMarker(index)}`);
      marker.setAttribute('aria-hidden', 'true');
      b.append(marker, el('span', 'sn-option-text', text), el('span', 'sn-tag'));
      const spot = positions[index] ?? CENTER;
      b.style.left = `${spot.x}%`;
      b.style.top = `${spot.y}%`;
      b.addEventListener('click', () => hooks.choose(index));
      b.addEventListener('focus', () => hooks.focusOption(index));
      optionHost.append(b);
      buttons.push(b);
    });
  }

  function placePlanchette(state: FlowState, question: Question): void {
    let target: Point = CENTER;
    let index = -1;
    if (question.type === 'multipleChoice') {
      const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
      index = feedback ? (typeof state.answered?.response === 'number' ? state.answered.response : -1) : state.selected;
      if (index >= 0) target = planchetteTarget(positions, index);
    }
    planchette.style.left = `${target.x}%`;
    planchette.style.top = `${target.y}%`;
    const chosen = index >= 0 ? buttons[index] : undefined;
    planchette.style.width = chosen ? `${chosen.offsetWidth + 18}px` : '76px';
    planchette.style.height = chosen ? `${chosen.offsetHeight + 18}px` : '76px';
    planchette.classList.toggle('is-resting', chosen === undefined);
  }

  function markOptions(state: FlowState, question: Question): void {
    const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
    const picked = feedback && typeof state.answered?.response === 'number' ? state.answered.response : -1;
    buttons.forEach((b, index) => {
      const right = feedback && question.type === 'multipleChoice' && index === question.correctIndex;
      const wrong = feedback && index === picked && !right;
      b.classList.toggle('is-picked', state.phase === 'moving' && index === state.selected);
      b.classList.toggle('is-right', right);
      b.classList.toggle('is-wrong', wrong);
      const tag = b.querySelector('.sn-tag');
      if (tag) tag.textContent = right ? 'Right' : wrong ? 'Not quite' : '';
    });
    input.readOnly = state.phase !== 'asking';
  }

  function buildFeedback(state: FlowState): void {
    window.clearTimeout(hintTimer);
    feedbackHost.replaceChildren();
    board.inert = false;
    const answered = state.answered;
    if (!answered) return;
    if (state.phase === 'right') {
      const banner = el('div', 'sn-banner is-right');
      banner.append(el('p', 'sn-banner-title', 'Right'));
      const next = button('Next question', hooks.advance);
      banner.append(next);
      feedbackHost.append(banner);
      next.focus();
    } else if (state.phase === 'hint') {
      const banner = el('div', 'sn-banner is-wrong');
      banner.append(el('p', 'sn-banner-title', 'Not quite'));
      const why = button('Show me why', hooks.advance);
      banner.append(why);
      feedbackHost.append(banner);
      why.focus();
      hintTimer = window.setTimeout(hooks.advance, HINT_MS);
    } else if (state.phase === 'card') {
      board.inert = true;
      const scrim = el('div', 'sn-scrim');
      const card = el('div', 'sn-card');
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-labelledby', 'sn-card-title');
      const title = el('h3', 'sn-card-title', 'Not quite');
      title.id = 'sn-card-title';
      const right = el('p', 'sn-card-right');
      right.append('The right answer: ', el('strong', undefined, answered.correctText));
      card.append(title, right);
      if (answered.reason) card.append(el('p', 'sn-card-reason', `About your choice: ${answered.reason}`));
      card.append(el('p', 'sn-card-explain', answered.explanation));
      const go = button('Continue', hooks.advance);
      card.append(go);
      feedbackHost.append(scrim, card);
      go.focus();
    }
  }

  function lineFor(state: FlowState): string {
    if (state.phase === 'right' || state.phase === 'hint' || state.phase === 'card') return state.answered?.line ?? '';
    return state.session.answered === 0 ? state.welcome : state.lead;
  }

  return {
    root,
    update(state) {
      const question = questionOf(state);
      if (!question) return;
      const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
      const key = `${state.session.answered - (feedback ? 1 : 0)}:${question.id}`;
      root.dataset.phase = state.phase;
      root.style.setProperty('--glow', String(glowFor(state.session.streak)));
      stats.textContent = `Question ${state.session.answered + (feedback ? 0 : 1)} · Score ${state.session.score}`;

      const rebuilt = key !== shownKey;
      if (rebuilt) {
        buildQuestion(question);
        shownKey = key;
      }
      markOptions(state, question);
      placePlanchette(state, question);

      // The spirit's line is typed for the eyes and spoken once through the live region.
      const line = lineFor(state);
      if (line !== lastLine) {
        lastLine = line;
        stopTyping();
        bubble.hidden = line === '';
        stopTyping = typeInto(bubble, line);
        if (line !== '') announce(`${feedback ? (state.answered?.correct ? 'Right. ' : 'Not quite. ') : ''}${line}`);
      }

      if (state.phase !== shownPhase) {
        const before = shownPhase;
        shownPhase = state.phase;
        buildFeedback(state);
        if (state.phase === 'asking' && (rebuilt || before === 'card' || before === 'right' || before === 'hint')) {
          (buttons[state.selected] ?? (question.type === 'numeric' ? input : buttons[0]))?.focus();
        }
      } else if (state.phase === 'asking') {
        // An arrow key moved the selection: the focus follows it.
        const wanted = buttons[state.selected];
        if (wanted && document.activeElement !== wanted && board.contains(document.activeElement)) wanted.focus();
      }
    },
    dispose() {
      window.clearTimeout(hintTimer);
      stopTyping();
    },
  };
}
