// Entry point of the Séance Tutor: loads the lesson with the kit loader, then moves between the title,
// the séance and the results. All game rules live in the kit and in game/flow.ts.
import './ui/style.css';
import {
  FONTS,
  PALETTE,
  PALETTE_NAMES,
  buildReport,
  loadPack,
  playablePack,
  reportToText,
  resolvePackRequest,
  type PackRequest,
  type QuestionPack,
} from '@hlk/kit';
import { advance, choose, select, start, submit, type FlowState } from './game/flow';
import { DEFAULT_LESSON_HREF, hollowmereHref, lessonRequest } from './links';
import { createPlayView, type PlayHooks, type PlayView } from './ui/board';
import { el, reducedMotion } from './ui/dom';
import { messageScreen, resultsScreen, titleScreen } from './ui/screens';

/** How long the planchette takes to glide to the chosen option, in milliseconds. */
const GLIDE_MS = 600;

const app = document.getElementById('app');
if (!app) throw new Error('Missing #app container');

// Palette tokens and font stacks become CSS variables, so style.css never writes a color of its own.
for (const name of PALETTE_NAMES) document.documentElement.style.setProperty(`--hlk-${name}`, PALETTE[name]);
document.documentElement.style.setProperty('--font-text', FONTS.typewriter);
document.documentElement.style.setProperty('--font-numbers', FONTS.numbers);
document.documentElement.style.setProperty('--font-title', FONTS.title);

let request: PackRequest = { kind: 'showcase' };
let pack: QuestionPack | null = null;
let skipped = 0;
let flow: FlowState | null = null;
let play: PlayView | null = null;

function newSeed(): number {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return (bytes[0] ?? 1) % 2_000_000_000;
}

function show(node: HTMLElement): void {
  play?.dispose();
  play = null;
  app?.replaceChildren(node);
}

function showProblem(heading: string, text: string, withHollowmere: boolean): void {
  const screen = messageScreen({
    heading,
    text,
    buttonLabel: 'Play the bundled lesson',
    onClick: () => window.location.assign(DEFAULT_LESSON_HREF),
    ...(withHollowmere ? { linkLabel: 'Play this lesson in Hollowmere', linkHref: hollowmereHref(request) } : {}),
  });
  show(screen.root);
  screen.main?.focus();
}

function apply(next: FlowState): void {
  if (next === flow) return;
  flow = next;
  if (flow.phase === 'done') showResults();
  else play?.update(flow);
}

const hooks: PlayHooks = {
  choose(index) {
    if (!flow) return;
    const moving = choose(flow, index);
    if (moving === flow) return;
    apply(moving);
    // The planchette glides first, then the answer goes to the kit.
    window.setTimeout(() => {
      if (flow === moving) apply(submit(moving, index));
    }, reducedMotion() ? 0 : GLIDE_MS);
  },
  numeric(text) {
    if (flow) apply(submit(flow, text));
  },
  focusOption(index) {
    if (flow && flow.phase === 'asking' && flow.selected !== index) apply({ ...flow, selected: index });
  },
  arrow(key) {
    if (flow) apply(select(flow, key));
  },
  advance() {
    if (flow) apply(advance(flow));
  },
};

function beginPlay(): void {
  if (!pack || !flow) return;
  const root = el('main');
  show(root);
  play = createPlayView(root, hooks);
  play.update(flow);
}

function showTitle(): void {
  if (!pack || !flow) return;
  const title = titleScreen({ packTitle: pack.title, welcome: flow.welcome, skipped, onBegin: beginPlay });
  show(title.root);
  title.begin.focus();
}

function showResults(): void {
  if (!pack || !flow) return;
  const report = buildReport(flow.session);
  const results = resultsScreen({
    report,
    reportText: reportToText(report),
    closing: flow.closing,
    skipped,
    hollowmereHref: hollowmereHref(request),
    onAgain: () => {
      if (!pack) return;
      flow = start(pack, newSeed(), skipped);
      beginPlay();
    },
  });
  show(results.root);
  results.heading.focus();
}

async function boot(): Promise<void> {
  show(messageScreen({ heading: 'Lighting the candles', text: 'One moment, please.' }).root);
  request = lessonRequest(resolvePackRequest(window.location.search));
  const loaded = await loadPack(request, { apiBase: String(import.meta.env.VITE_API_BASE ?? '/api') });
  if (!loaded.ok) {
    console.warn('The lesson could not be loaded.', loaded.messages);
    showProblem('The spirits could not find that lesson.', 'Check the link, or try the bundled lesson.', false);
    return;
  }
  const playable = playablePack(loaded.pack);
  if (!playable.ok) {
    console.warn('The lesson has too few questions for the spirit board.', playable.messages);
    showProblem(
      'This lesson needs puzzles the spirit board cannot show.',
      'Hollowmere can play every kind of question.',
      true,
    );
    return;
  }
  pack = playable.pack;
  skipped = playable.skipped;
  flow = start(pack, newSeed(), skipped);
  showTitle();
}

boot().catch((error: unknown) => {
  console.error(error);
  showProblem('Something went quiet.', 'The séance could not start. Please try again.', false);
});
