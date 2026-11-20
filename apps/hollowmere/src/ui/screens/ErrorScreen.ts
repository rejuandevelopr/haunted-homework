import { limitMessages } from './errorMessages';
import { createBrand, createPlankButton, createScreenRoot } from './screenDom';

export interface ErrorScreenOptions {
  /** Readable messages. Written with `textContent`, so pack text never runs as markup. */
  readonly messages: readonly string[];
  /** Called by the "Play the demo" button. */
  readonly onPlayDemo: () => void;
}

export interface ErrorScreen {
  readonly root: HTMLElement;
  dispose(): void;
}

/** The error screen: what went wrong, and a "Play the demo" button that loads the showcase pack. */
export function showErrorScreen(parent: HTMLElement, options: ErrorScreenOptions): ErrorScreen {
  const root = createScreenRoot('hlk-screen-error');

  const panel = document.createElement('section');
  panel.className = 'hlk-panel';
  panel.setAttribute('role', 'alertdialog');
  panel.setAttribute('aria-labelledby', 'hlk-error-title');
  panel.setAttribute('aria-describedby', 'hlk-error-messages');

  const title = document.createElement('h1');
  title.id = 'hlk-error-title';
  title.className = 'hlk-panel-title';
  title.textContent = 'The spirits could not read this lesson.';

  const list = document.createElement('ul');
  list.id = 'hlk-error-messages';
  list.className = 'hlk-message-list';
  for (const message of limitMessages(options.messages)) {
    const item = document.createElement('li');
    item.textContent = message;
    list.append(item);
  }

  const demo = createPlankButton('Play the demo', options.onPlayDemo);
  panel.append(title, list, demo);
  root.append(createBrand(), panel);
  parent.appendChild(root);
  demo.focus();
  return { root, dispose: () => root.remove() };
}
