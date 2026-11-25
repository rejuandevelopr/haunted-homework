// Entry point of the Lesson Studio page (/studio/). It owns the state machine and swaps the views.
// No Three.js is loaded here: only the kit, the Studio views and the API call.
import { PALETTE, PALETTE_NAMES } from '@hlk/kit';
import { requestGenerate, savePack } from './api';
import { el, type View } from './dom';
import { showForm } from './form';
import { showPreview, type PreviewView } from './preview';
import { showShare } from './share';
import { shareLinks } from './shareModel';
import { showFailure, showGenerating, showSaving } from './status';
import { INITIAL_STATE, reduce, type StudioEvent, type StudioState } from './studioModel';
import './studio.css';

const app = document.getElementById('studio');
if (!app) throw new Error('Missing #studio container');

// Palette tokens become CSS variables, so studio.css never writes a color of its own.
for (const name of PALETTE_NAMES) document.documentElement.style.setProperty(`--hlk-${name}`, PALETTE[name]);

const header = el('header', 'st-header');
header.append(el('h1', 'st-brand', 'HAUNTED HOMEWORK'), el('p', 'st-tagline', 'LESSON CREATOR'));
const main = el('main', 'st-main');
main.id = 'main';
app.append(header, main);

let state: StudioState = INITIAL_STATE;
let view: (View & { focus?: () => void; focusCard?: PreviewView['focusCard'] }) | null = null;
/** Which card to focus after the cards are drawn again (after a delete). */
let focusAfterRender: number | null = null;

function render(): void {
  view?.dispose();
  view = null;
  const current = state;
  switch (current.name) {
    case 'form': {
      const form = showForm(main, { values: current.values, onSubmit: (values) => dispatch({ type: 'submit', values }) });
      view = form;
      form.focus();
      break;
    }
    case 'generating':
      view = showGenerating(main);
      break;
    case 'error': {
      const failure = showFailure(main, {
        failure: current.failure,
        onRetry: () => dispatch({ type: 'retry' }),
        onEdit: () => dispatch({ type: 'backToForm' }),
      });
      view = failure;
      failure.focus();
      break;
    }
    case 'preview': {
      const preview = showPreview(main, {
        pack: current.pack,
        notice: current.notice,
        onDelete: (id) => {
          const index = current.pack.questions.findIndex((question) => question.id === id);
          focusAfterRender = index;
          dispatch({ type: 'deleteQuestion', id });
        },
        onSave: () => dispatch({ type: 'save' }),
        onBack: () => dispatch({ type: 'backToForm' }),
      });
      view = preview;
      preview.focusCard(focusAfterRender ?? 0);
      focusAfterRender = null;
      break;
    }
    case 'saving':
      view = showSaving(main);
      break;
    case 'shared': {
      const share = showShare(main, {
        title: current.pack.title,
        questionCount: current.pack.questions.length,
        links: shareLinks(window.location.origin, current.id, import.meta.env.VITE_SEANCE_URL),
        clipboard: navigator.clipboard,
        onStartOver: () => dispatch({ type: 'startOver' }),
      });
      view = share;
      share.focus();
      break;
    }
  }
}

async function save(started: Extract<StudioState, { name: 'saving' }>): Promise<void> {
  const outcome = await savePack(started.pack);
  // A late answer for a screen that is gone changes nothing.
  if (state !== started) return;
  dispatch(outcome.ok ? { type: 'saved', id: outcome.id } : { type: 'saveFailed', failure: outcome.failure });
}

async function generate(started: Extract<StudioState, { name: 'generating' }>): Promise<void> {
  const outcome = await requestGenerate(started.input);
  // A late answer for a screen that is gone changes nothing.
  if (state !== started) return;
  dispatch(outcome.ok ? { type: 'generated', pack: outcome.pack, repaired: outcome.repaired } : { type: 'failed', failure: outcome.failure });
}

function dispatch(event: StudioEvent): void {
  const next = reduce(state, event);
  if (next === state) return;
  state = next;
  render();
  if (state.name === 'generating') void generate(state);
  else if (state.name === 'saving') void save(state);
}

render();
