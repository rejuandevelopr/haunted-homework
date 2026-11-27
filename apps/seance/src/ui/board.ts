// The séance screen in the Ghost Flashlight look: the question in its own dim light at the top, the answers written
// on the wall (seen only inside the beam), the friendly ghost after a right answer and a dust puff after a wrong one.
// `createPlayView` builds the screen once. `update(state)` redraws it from a `FlowState` and never changes the state.
import type { Question } from '@hlk/kit';
import { beamTarget, isBoardKey, seedFrom, wallPositions, type Point } from '../board/boardModel';
import type { FlowState } from '../game/flow';
import type { Scene } from '../scene/scene';
import { ghostVisible, puffVisible } from '../scene/sceneModel';
import { SPIRIT_NAME } from '../spirit/lines';
import { announce, button, el, typeInto } from './dom';

/** How long the hint shows before the explanation card opens by itself, in milliseconds. */
const HINT_MS = 1800;
/** Where the ghost and the puff go when there is no answer on the wall (a numeric question). */
const MIDDLE: Point = { x: 50, y: 58 };

/** What the player can do. `main.ts` turns these into flow steps. */
export interface PlayHooks {
  /** A click, tap or Enter on answer `index`. */
  readonly choose: (index: number) => void;
  /** The numeric form was sent with this text. */
  readonly numeric: (text: string) => void;
  /** Answer `index` got focus (Tab or click): the beam follows. */
  readonly focusOption: (index: number) => void;
  /** An arrow key was pressed on the answers. */
  readonly arrow: (key: string) => void;
  /** The player asked to go on (Next, Show me why, Continue). */
  readonly advance: () => void;
}

/** The screen. */
export interface PlayView {
  update(state: FlowState): void;
  dispose(): void;
}

/** A cute cartoon ghost: round head, wavy hem, rosy cheeks, little arms up. Not scary. */
const GHOST_ART = `
<svg viewBox="0 0 100 120" aria-hidden="true" focusable="false">
  <path class="g-arm" d="M14 62 C2 56 0 44 6 38 C12 42 16 50 20 56 Z M86 62 C98 56 100 44 94 38 C88 42 84 50 80 56 Z" />
  <path class="g-body" d="M12 108 V52 C12 22 29 6 50 6 C71 6 88 22 88 52 V108 L76 97 L63 108 L50 97 L37 108 L24 97 Z" />
  <ellipse class="g-eye" cx="36" cy="50" rx="6" ry="8" /><ellipse class="g-eye" cx="64" cy="50" rx="6" ry="8" />
  <circle class="g-shine" cx="38" cy="46" r="2.2" /><circle class="g-shine" cx="66" cy="46" r="2.2" />
  <ellipse class="g-cheek" cx="27" cy="64" rx="6" ry="4" /><ellipse class="g-cheek" cx="73" cy="64" rx="6" ry="4" />
  <ellipse class="g-mouth" cx="50" cy="68" rx="6" ry="7" />
</svg>`;

function questionOf(state: FlowState): Question | null {
  const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
  return feedback && state.answered ? state.answered.question : (state.session.current?.question ?? null);
}

/** Builds the séance screen into the scene. */
export function createPlayView(scene: Scene, hooks: PlayHooks): PlayView {
  scene.reset();

  // Top, always readable: the spirit with its line, the question number and score, then the question itself.
  const header = el('header', 'sn-head');
  header.append(el('p', 'sn-spirit-name', SPIRIT_NAME));
  const bubble = el('p', 'sn-bubble');
  bubble.setAttribute('aria-hidden', 'true');
  const stats = el('p', 'sn-stats');
  header.append(bubble, stats);
  const heading = el('h2', 'sn-question-text');
  heading.id = 'sn-question-text';
  scene.top.append(header, heading);

  // The wall: the answers as a normal list. Only the beam shows them, but a screen reader reads every one.
  const list = el('ul', 'sn-answers');
  list.setAttribute('role', 'list');
  list.setAttribute('aria-labelledby', 'sn-question-text');
  scene.wall.append(list);

  // Numeric questions: a chalk underline field, always visible.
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
  const spell = el('button', 'sn-textbutton', 'Spell it');
  spell.type = 'submit';
  form.append(label, input, spell);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    hooks.numeric(input.value);
  });
  const feedbackHost = el('div', 'sn-feedback');
  scene.front.append(form, feedbackHost);

  let buttons: HTMLButtonElement[] = [];
  let positions: readonly Point[] = [];
  let shownKey = '';
  let shownPhase = '';
  let lastLine: string | null = null;
  let stopTyping: () => void = () => undefined;
  let hintTimer = 0;

  list.addEventListener('keydown', (event) => {
    if (isBoardKey(event.key)) {
      event.preventDefault();
      hooks.arrow(event.key);
    }
  });

  function buildQuestion(question: Question, key: string): void {
    heading.textContent = question.prompt;
    list.replaceChildren();
    buttons = [];
    positions = [];
    const numeric = question.type === 'numeric';
    form.hidden = !numeric;
    if (numeric) {
      input.value = '';
      return;
    }
    if (question.type !== 'multipleChoice') return;
    positions = wallPositions(question.options.length, seedFrom(key));
    question.options.forEach((text, index) => {
      const item = el('li', 'sn-answer');
      const spot = positions[index] ?? MIDDLE;
      item.style.left = `${spot.x}%`;
      item.style.top = `${spot.y}%`;
      // A little hand-written tilt, from -2.5 to 2.5 degrees, the same every time for the same question.
      item.style.setProperty('--tilt', `${((seedFrom(`${key}:${index}`) % 51) / 10 - 2.5).toFixed(1)}deg`);
      const b = el('button', 'sn-option');
      b.type = 'button';
      b.dataset.index = String(index);
      b.append(el('span', 'sn-option-text', text), el('span', 'sn-tag'));
      b.addEventListener('click', () => hooks.choose(index));
      b.addEventListener('focus', () => hooks.focusOption(index));
      item.append(b);
      list.append(item);
      buttons.push(b);
    });
  }

  /** Where the answer the player picked is, or the middle of the wall when there is none. */
  function chosenSpot(state: FlowState): Point {
    const response = state.answered?.response;
    return typeof response === 'number' ? beamTarget(positions, response) : MIDDLE;
  }

  /** With the keyboard the beam goes to the selected answer. A mouse or finger steers it by itself. */
  function aimBeam(state: FlowState, question: Question): void {
    if (scene.pointerActive()) return;
    const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
    if (question.type === 'multipleChoice' && positions.length > 0) {
      scene.beamToPct(feedback ? chosenSpot(state) : beamTarget(positions, state.selected));
    } else {
      scene.beamToPct(MIDDLE);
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
      // With the ghost out, the right answer is written just below it instead of on its body.
      b.parentElement?.classList.toggle('is-below-ghost', right && ghostVisible(state));
      b.classList.toggle('is-wrong', wrong);
      const tag = b.querySelector('.sn-tag');
      if (tag) tag.textContent = right ? 'Right' : wrong ? 'Not quite' : '';
    });
    input.readOnly = state.phase !== 'asking';
  }

  /** The ghost (only after a right answer) or the dust puff (only after a wrong one), and the lines under them. */
  function buildFeedback(state: FlowState): void {
    window.clearTimeout(hintTimer);
    feedbackHost.replaceChildren();
    scene.ghosts.replaceChildren();
    scene.wall.inert = false;
    form.inert = false;
    scene.lights.inert = false;
    const answered = state.answered;
    if (!answered) return;
    const spot = chosenSpot(state);
    if (ghostVisible(state)) {
      const ghost = el('div', 'sn-ghost');
      ghost.style.left = `${spot.x}%`;
      ghost.style.top = `${spot.y}%`;
      ghost.insertAdjacentHTML('afterbegin', GHOST_ART);
      ghost.append(el('span', 'sn-boo', 'Boo!'));
      scene.ghosts.append(ghost);
    }
    if (puffVisible(state)) {
      const puff = el('div', 'sn-puff');
      puff.style.left = `${spot.x}%`;
      puff.style.top = `${spot.y}%`;
      for (let i = 0; i < 6; i += 1) puff.append(el('i'));
      scene.ghosts.append(puff);
    }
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
      scene.wall.inert = true;
      form.inert = true;
      scene.lights.inert = true;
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
    update(state) {
      const question = questionOf(state);
      if (!question) return;
      const feedback = state.phase === 'right' || state.phase === 'hint' || state.phase === 'card';
      const key = `${state.session.answered - (feedback ? 1 : 0)}:${question.id}`;
      scene.root.dataset.phase = state.phase;
      stats.textContent = `Question ${state.session.answered + (feedback ? 0 : 1)} · Score ${state.session.score}`;

      const rebuilt = key !== shownKey;
      if (rebuilt) {
        buildQuestion(question, key);
        shownKey = key;
      }
      markOptions(state, question);
      aimBeam(state, question);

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
        if (wanted && document.activeElement !== wanted && list.contains(document.activeElement)) wanted.focus();
      }
    },
    dispose() {
      window.clearTimeout(hintTimer);
      stopTyping();
    },
  };
}
