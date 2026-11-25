import { createBrand, createPlankButton, createScreenRoot, focusFirst } from './screenDom';
import { markTitleReady } from './titleReady';

export interface TitleScreenOptions {
  /** The pack title. Written with `textContent`, so pack text never runs as markup. */
  readonly packTitle: string;
  readonly onPlay: () => void;
  readonly onSettings: () => void;
  /** Opens the lesson picker. */
  readonly onChooseLesson: () => void;
}

export interface TitleScreen {
  readonly root: HTMLElement;
  /** Puts the keyboard focus back on "Choose a lesson", for example when the picker closes. */
  focusChooseLesson(): void;
  dispose(): void;
}

/** The text before the pack title (requirement 4.1). */
export const TITLE_TAG_PREFIX = 'Tonight in Hollowmere: ';

/**
 * The title screen (requirement 4.1, docs/concept/title.jpg): the logo, a parchment tag with the pack title,
 * and the "Play", "Choose a lesson" and "Settings" plank buttons. The street scene shows behind it with the camera fly through.
 */
export function showTitleScreen(parent: HTMLElement, options: TitleScreenOptions): TitleScreen {
  const root = createScreenRoot('hlk-screen-title');

  const top = document.createElement('div');
  top.className = 'hlk-title-top';
  const tag = document.createElement('p');
  tag.className = 'hlk-tag';
  tag.textContent = TITLE_TAG_PREFIX + options.packTitle;
  top.append(createBrand('h1'), tag);

  const menu = document.createElement('nav');
  menu.className = 'hlk-menu';
  menu.setAttribute('aria-label', 'Main menu');
  const play = createPlankButton('Play', options.onPlay);
  play.classList.add('hlk-plank-big');
  const choose = createPlankButton('Choose a lesson', options.onChooseLesson, false);
  choose.dataset.action = 'choose-lesson';
  menu.append(play, choose, createPlankButton('Settings', options.onSettings, false));

  root.append(top, menu);
  parent.appendChild(root);
  focusFirst(root);
  // The buttons are in the page, enabled and focused: the first load is done (requirement 19.3).
  markTitleReady();
  return {
    root,
    focusChooseLesson: () => choose.focus(),
    dispose: () => root.remove(),
  };
}
