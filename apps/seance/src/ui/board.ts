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

/** One decorative character on the board, as SVG text. The board is only for looks: none of this is clickable. */
function boardChar(char: string, x: number, y: number, rotate = 0): string {
  const spin = rotate === 0 ? '' : ` transform="rotate(${rotate.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})"`;
  return `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}"${spin}>${char}</text>`;
}

/** The alphabet in two arches (A to M over the middle, N to Z under it), the numbers 0 to 9 and GOODBYE. */
function boardLetters(): string {
  const parts: string[] = [];
  const point = (angle: number): [number, number] => [
    50 + 40 * Math.cos((angle * Math.PI) / 180),
    50 + 29 * Math.sin((angle * Math.PI) / 180),
  ];
  [...'ABCDEFGHIJKLM'].forEach((char, i) => {
    const angle = 215 + (i * 110) / 12;
    const [x, y] = point(angle);
    parts.push(boardChar(char, x, y, angle + 90));
  });
  [...'NOPQRSTUVWXYZ'].forEach((char, i) => {
    const angle = 145 - (i * 110) / 12;
    const [x, y] = point(angle);
    parts.push(boardChar(char, x, y, angle - 90));
  });
  [...'0123456789'].forEach((char, i) => parts.push(boardChar(char, 27 + i * 5.1, 89)));
  return `<g class="a-letters">${parts.join('')}</g>`;
}

const BOARD_ART = `
<svg class="sn-art" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  <rect class="a-board" x="1.5" y="1.5" width="97" height="97" rx="9" />
  <ellipse class="a-ring" cx="50" cy="50" rx="46" ry="46" />
  <ellipse class="a-ring a-ring-in" cx="50" cy="50" rx="13" ry="12" />
  <circle class="a-sun" cx="9" cy="9" r="3.4" />
  <path class="a-moon" d="M91 5.6a4 4 0 1 0 4 6a5 5 0 0 1-4-6z" />
  <g class="a-words"><text x="21" y="10.4">YES</text><text x="79" y="10.4">NO</text><text x="50" y="96.5" class="a-bye">GOODBYE</text></g>
  ${boardLetters()}
  <circle class="a-star" cx="8" cy="92" r="1" /><circle class="a-star" cx="13" cy="95" r="0.8" />
  <circle class="a-star" cx="92" cy="92" r="1" /><circle class="a-star" cx="87" cy="95" r="0.8" />
</svg>`;

/** A heart-shaped wooden planchette with a glass window. The tip points at the option. */
const PLANCHETTE_ART = `
<svg viewBox="0 0 90 100" aria-hidden="true" focusable="false">
  <path class="p-wood" d="M45 97 C14 70 3 46 3 28 C3 12 15 3 27 3 C35 3 42 7 45 14 C48 7 55 3 63 3 C75 3 87 12 87 28 C87 46 76 70 45 97 Z" />
  <path class="p-grain" d="M18 22 C26 17 35 19 39 25 M51 25 C55 19 64 17 72 22 M32 64 C38 70 42 74 45 80" />
  <circle class="p-glass" cx="45" cy="45" r="15" />
  <path class="p-shine" d="M36 41 A11 11 0 0 1 43 34" />
</svg>`;

/**
 * How bright the candles burn, from 0 to 1: a base glow that grows a little with each right answer in a row,
 * a clear boost while a right answer is shown, and a soft dip after a wrong one.
 */
function glowFor(streak: number, phase: FlowState['phase']): number {
  if (phase === 'hint' || phase === 'card') return 0.22;
  return Math.min(1, 0.3 + streak * 0.12 + (phase === 'right' ? 0.4 : 0));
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
  planchette.insertAdjacentHTML('afterbegin', PLANCHETTE_ART);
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
  let rotation = 0;
  let placedOnce = false;
  let lastDraw: { readonly state: FlowState; readonly question: Question } | null = null;
  // The board is square and scales with the window, so the planchette is placed again when it resizes.
  const onResize = (): void => {
    if (lastDraw) placePlanchette(lastDraw.state, lastDraw.question);
  };
  window.addEventListener('resize', onResize);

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

  /**
   * The planchette glides to the option from the middle of the board: its tip touches the edge of the option
   * that faces the middle, and its body turns to point that way. On a numeric question it rests in the middle.
   */
  function placePlanchette(state: FlowState, question: Question): void {
    lastDraw = { state, question };
    const w = board.clientWidth;
    const h = board.clientHeight;
    if (w === 0 || h === 0) return;
    let index = -1;
    if (question.type === 'multipleChoice') {
      const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
      index = feedback ? (typeof state.answered?.response === 'number' ? state.answered.response : -1) : state.selected;
    }
    const chosen = index >= 0 ? buttons[index] : undefined;
    let tipX = w / 2;
    let tipY = h * 0.6;
    let turn = 0;
    if (chosen) {
      // The board model says where the option is (always a real option); the button gives its size in pixels.
      const spot = planchetteTarget(positions, index);
      const cx = (spot.x / 100) * w;
      const cy = (spot.y / 100) * h;
      const dx = cx - w / 2;
      const dy = cy - h / 2;
      const length = Math.hypot(dx, dy) || 1;
      const reachX = Math.abs(dx) > 0.5 ? chosen.offsetWidth / 2 / Math.abs(dx) : Infinity;
      const reachY = Math.abs(dy) > 0.5 ? chosen.offsetHeight / 2 / Math.abs(dy) : Infinity;
      const edge = Math.min(1, reachX, reachY);
      tipX = cx - dx * edge + (dx / length) * 5;
      tipY = cy - dy * edge + (dy / length) * 5;
      turn = (Math.atan2(dy, dx) * 180) / Math.PI - 90;
    }
    // Turn the short way round.
    rotation += ((turn - rotation + 540) % 360) - 180;
    if (!placedOnce) planchette.style.transition = 'none';
    planchette.style.left = `${tipX.toFixed(1)}px`;
    planchette.style.top = `${tipY.toFixed(1)}px`;
    planchette.style.transform = `translate(-50%, -100%) rotate(${rotation.toFixed(1)}deg)`;
    if (!placedOnce) {
      void planchette.offsetWidth;
      planchette.style.transition = '';
      placedOnce = true;
    }
  }

  function markOptions(state: FlowState, question: Question): void {
    const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
    const picked = feedback && typeof state.answered?.response === 'number' ? state.answered.response : -1;
    buttons.forEach((b, index) => {
      const right = feedback && question.type === 'multipleChoice' && index === question.correctIndex;
      const wrong = feedback && index === picked && !right;
      b.classList.toggle('is-picked', state.phase === 'moving' && index === state.selected);
      b.classList.toggle('is-current', (state.phase === 'asking' || state.phase === 'moving') && index === state.selected);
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
      root.style.setProperty('--glow', glowFor(state.session.streak, state.phase).toFixed(2));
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
      window.removeEventListener('resize', onResize);
      window.clearTimeout(hintTimer);
      stopTyping();
    },
  };
}
