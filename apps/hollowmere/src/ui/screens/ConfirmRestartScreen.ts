import { createPanel, createPlankButton, createScreenRoot, focusFirst } from './screenDom';

export interface ConfirmRestartOptions {
  readonly onRestart: () => void;
  readonly onKeepPlaying: () => void;
}

export interface ConfirmRestartScreen {
  readonly root: HTMLElement;
  dispose(): void;
}

/** The question of requirement 4.5. */
export const RESTART_QUESTION = 'Start the level again? This run will not be in the report.';

/** The restart confirmation: "Restart" and "Keep playing" (requirements 4.5, 4.6). */
export function showConfirmRestartScreen(parent: HTMLElement, options: ConfirmRestartOptions): ConfirmRestartScreen {
  const root = createScreenRoot('hlk-screen-overlay');
  const { panel } = createPanel('hlk-confirm-title', 'Restart level?');
  panel.setAttribute('role', 'alertdialog');
  panel.setAttribute('aria-describedby', 'hlk-confirm-text');

  const text = document.createElement('p');
  text.id = 'hlk-confirm-text';
  text.className = 'hlk-panel-text';
  text.textContent = RESTART_QUESTION;

  const buttons = document.createElement('div');
  buttons.className = 'hlk-menu';
  buttons.append(
    createPlankButton('Restart', options.onRestart, false),
    createPlankButton('Keep playing', options.onKeepPlaying),
  );

  panel.append(text, buttons);
  root.append(panel);
  parent.appendChild(root);
  focusFirst(root);
  return { root, dispose: () => root.remove() };
}
