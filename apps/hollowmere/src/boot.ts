// Entry point. Resolves and loads the pack first; the town and the game (main.ts) are started only
// when the pack passed validatePack. Otherwise the error screen shows (requirement 3.5).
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
const result = await loadPack(resolvePackRequest(window.location.search));
if (result.ok) {
  try {
    const { startGame } = await import('./main');
    await startGame(result.pack);
    loading.dispose();
  } catch (error) {
    console.error(error);
    loading.dispose();
    showError(['The town could not be built. Reload the page to try again.']);
  }
} else {
  loading.dispose();
  showError(result.messages);
}
