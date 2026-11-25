import { lessonMeta, type LessonEntry } from '../../content/lessons';
import type { BundledName } from '../../content/bundledNames';
import { createPanel, createPlankButton, createScreenRoot } from './screenDom';

export interface LessonPickerOptions {
  readonly lessons: readonly LessonEntry[];
  /** The bundled lesson being played now, marked in the list. Null for a lesson from the API. */
  readonly currentName: BundledName | null;
  /** One friendly line above the list, for example when a shared lesson could not be loaded. Written with `textContent`. */
  readonly notice?: string;
  /** Address of the Lesson Studio, for the "Make your own lesson" link. */
  readonly studioHref: string;
  readonly onChoose: (name: BundledName) => void;
  readonly onClose: () => void;
}

export interface LessonPicker {
  readonly root: HTMLElement;
  dispose(): void;
}

/** Heading of the picker. */
export const PICKER_TITLE = 'Choose a lesson';

/**
 * The lesson picker: a parchment panel over the title screen with one button per bundled lesson, a link to the
 * Lesson Studio and a "Back" button. It works with no network. Escape closes it. All text is set with `textContent`.
 */
export function showLessonPicker(parent: HTMLElement, options: LessonPickerOptions): LessonPicker {
  const root = createScreenRoot('hlk-screen-overlay', 'hlk-screen-picker');
  const { panel } = createPanel('hlk-picker-title', PICKER_TITLE);
  panel.classList.add('hlk-picker-panel');

  if (options.notice) {
    const notice = document.createElement('p');
    notice.className = 'hlk-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = options.notice;
    panel.append(notice);
  }

  const list = document.createElement('ul');
  list.className = 'hlk-lesson-list';
  for (const lesson of options.lessons) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hlk-lesson';
    button.dataset.lesson = lesson.name;
    const isCurrent = lesson.name === options.currentName;
    if (isCurrent) button.setAttribute('aria-current', 'true');

    const title = document.createElement('span');
    title.className = 'hlk-lesson-title';
    title.textContent = lesson.title;
    const meta = document.createElement('span');
    meta.className = 'hlk-lesson-meta';
    meta.textContent = lessonMeta(lesson);
    button.append(title, meta);
    if (isCurrent) {
      // Words, not only a color: the lesson that is loaded now.
      const badge = document.createElement('span');
      badge.className = 'hlk-lesson-badge';
      badge.textContent = 'Playing now';
      button.append(badge);
    }
    button.addEventListener('click', () => options.onChoose(lesson.name));
    item.append(button);
    list.append(item);
  }

  const studio = document.createElement('a');
  studio.className = 'hlk-plank hlk-plank-link';
  studio.href = options.studioHref;
  studio.textContent = 'Make your own lesson';

  const back = createPlankButton('Back', options.onClose, false);
  back.dataset.action = 'close-picker';

  const actions = document.createElement('div');
  actions.className = 'hlk-picker-actions';
  actions.append(studio, back);
  panel.append(list, actions);
  root.append(panel);

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      options.onClose();
    }
  });

  parent.appendChild(root);
  // The current lesson first when there is one, so Enter keeps playing it; otherwise the first lesson.
  (root.querySelector<HTMLElement>('.hlk-lesson[aria-current="true"]') ?? root.querySelector<HTMLElement>('.hlk-lesson, .hlk-plank'))?.focus();
  return { root, dispose: () => root.remove() };
}
