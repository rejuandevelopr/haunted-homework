import { createPanel, createPlankButton, createScreenRoot, focusFirst } from './screenDom';

export interface PauseScreenOptions {
  readonly onResume: () => void;
  readonly onRestart: () => void;
  readonly onSettings: () => void;
  readonly onQuit: () => void;
}

export interface PauseScreen {
  readonly root: HTMLElement;
  /** Shows a line under the buttons, or clears it with an empty string. Announced to screen readers. */
  setHint(text: string): void;
  dispose(): void;
}

/** The pause menu (requirement 4.4): "Resume", "Restart level", "Settings" and "Quit to title". */
export function showPauseScreen(parent: HTMLElement, options: PauseScreenOptions): PauseScreen {
  const root = createScreenRoot('hlk-screen-overlay');
  const { panel } = createPanel('hlk-pause-title', 'Paused');

  const buttons = document.createElement('div');
  buttons.className = 'hlk-menu';
  buttons.append(
    createPlankButton('Resume', options.onResume),
    createPlankButton('Restart level', options.onRestart, false),
    createPlankButton('Settings', options.onSettings, false),
    createPlankButton('Quit to title', options.onQuit, false),
  );

  const hint = document.createElement('p');
  hint.className = 'hlk-hint';
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');

  panel.append(buttons, hint);
  root.append(panel);
  parent.appendChild(root);
  focusFirst(root);
  return {
    root,
    setHint: (text) => {
      hint.textContent = text;
    },
    dispose: () => root.remove(),
  };
}
