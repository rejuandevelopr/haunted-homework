// Entry point. Resolves and loads the pack first; the town and the game (main.ts) are started only
// when the pack passed validatePack. A shared lesson that cannot be loaded starts the demo lesson with the
// lesson picker open and a friendly line (lesson-studio-backend requirement 2). The error screen is for a
// bundled pack or a town that cannot be built (requirement 3.5). The decisions are in game/bootPlan.ts.
import type { QuestionPack } from '@hlk/kit';
import { planBoot, type StartOptions } from './game/bootPlan';
import { loadPack } from './game/packLoader';
import { resolvePackRequest } from './rules/packRequest';
import { showErrorScreen } from './ui/screens/ErrorScreen';
import { showLoadingScreen } from './ui/screens/LoadingScreen';

/** Reloads the page without the `pack` parameter, which loads the showcase pack. */
function playDemo(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('pack');
  window.location.assign(url);
}

function showError(messages: readonly string[]): void {
  document.getElementById('lock-hint')?.setAttribute('hidden', '');
  showErrorScreen(document.body, { messages, onPlayDemo: playDemo });
}

const loading = showLoadingScreen(document.body);

async function run(pack: QuestionPack, options: StartOptions): Promise<void> {
  try {
    const { startGame } = await import('./main');
    await startGame(pack, options);
    loading.dispose();
  } catch (error) {
    console.error(error);
    loading.dispose();
    showError(['The town could not be built. Reload the page to try again.']);
  }
}

const request = resolvePackRequest(window.location.search);
const plan = planBoot(request, await loadPack(request));
if (plan.action === 'start') {
  await run(plan.pack, plan.options);
} else if (plan.action === 'fallback') {
  // The details are for the console. The player sees one friendly line and the picker.
  console.warn('The shared lesson could not be loaded.', plan.details);
  const demo = await loadPack({ kind: 'showcase' });
  if (demo.ok) {
    await run(demo.pack, plan.options);
  } else {
    loading.dispose();
    showError(demo.messages);
  }
} else {
  loading.dispose();
  showError(plan.messages);
}
