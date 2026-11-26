import { reportToText, type LearningReport } from '@hlk/kit';
import type { BundledName } from '../../content/bundledNames';
import type { LessonEntry } from '../../content/lessons';
import { lessonHref, STUDIO_PATH } from '../../rules/lessonLinks';
import type { ScreenState } from '../../rules/screenFlow';
import type { Settings } from '../../rules/settings';
import { showConfirmRestartScreen } from './ConfirmRestartScreen';
import { showLessonPicker, type LessonPicker } from './LessonPicker';
import { showPauseScreen, type PauseScreen } from './PauseScreen';
import { buildResultsModel } from './resultsModel';
import { showResultsScreen } from './ResultsScreen';
import { showSettingsScreen } from './SettingsScreen';
import { showTitleScreen, type TitleScreen } from './TitleScreen';

/** What the menu buttons do. `Game` provides all of it. */
export interface MenuActions {
  play(): void;
  /** Asks for the pointer lock. Resolves false when the browser refuses it. */
  resume(): Promise<boolean>;
  openSettings(): void;
  closeSettings(): void;
  requestRestart(): void;
  cancelRestart(): void;
  confirmRestart(): void;
  quitToTitle(): void;
  changeSettings(settings: Settings): void;
  /** "Play again" on the results (requirement 18.6): a new session with a new seed, Zone 1. */
  playAgain(): void;
  /** The learning report of the run, from every answer in the session log (requirement 18.5). */
  learningReport(): LearningReport;
}

export interface MenusOptions {
  readonly parent: HTMLElement;
  readonly packTitle: string;
  readonly actions: MenuActions;
  /** The current settings, read each time the settings screen opens. */
  readonly settings: () => Settings;
  /** `import.meta.env.VITE_SEANCE_URL`. Empty or unset: the results have no "Try Séance Tutor" button. */
  readonly seanceUrl?: string;
  /** The id of a pack loaded from the API, or null for the showcase pack. */
  readonly remotePackId: string | null;
  /** Leaves for the Séance Tutor or another lesson. Defaults to `window.location.assign`. */
  readonly navigate?: (href: string) => void;
  /** The lessons the picker lists. */
  readonly lessons: readonly LessonEntry[];
  /** The bundled lesson that is loaded now, or null for a lesson from the API. */
  readonly currentLesson: BundledName | null;
  /** When set, the picker opens by itself the first time the title shows, with this line above the list. */
  readonly pickerNotice?: string;
  /** The address of this page, read when a lesson is chosen. Defaults to `window.location.href`. */
  readonly currentHref?: () => string;
}

/** Shown under the pause menu when the browser refuses the pointer lock on Resume. */
export const RESUME_AGAIN_HINT = 'Click Resume again to aim';

/**
 * Shows the menu screen that belongs to a screen state and removes the one before it. Screens that are not
 * menus (playing, explanation and so on) show nothing. Each menu is built fresh, so focus lands on its first
 * control every time it opens (requirement 4.8).
 */
export class Menus {
  private current: { dispose(): void } | null = null;
  private pause: PauseScreen | null = null;
  private title: TitleScreen | null = null;
  private picker: LessonPicker | null = null;
  /** The notice is used once: the first time the title shows. */
  private pendingNotice: string | undefined;

  constructor(private readonly options: MenusOptions) {
    this.pendingNotice = options.pickerNotice;
  }

  private navigate(href: string): void {
    (this.options.navigate ?? ((target: string) => window.location.assign(target)))(href);
  }

  /** Opens the lesson picker over the title. The title is inert meanwhile, so the keyboard stays in the picker. */
  private openPicker(notice?: string): void {
    if (this.picker || !this.title) return;
    this.title.root.inert = true;
    this.picker = showLessonPicker(this.options.parent, {
      lessons: this.options.lessons,
      currentName: this.options.currentLesson,
      ...(notice !== undefined ? { notice } : {}),
      studioHref: STUDIO_PATH,
      onChoose: (name) => {
        // Choosing the lesson that is already loaded just closes the picker.
        if (name === this.options.currentLesson) this.closePicker();
        else this.navigate(lessonHref((this.options.currentHref ?? (() => window.location.href))(), name));
      },
      onClose: () => this.closePicker(),
    });
  }

  private closePicker(): void {
    this.picker?.dispose();
    this.picker = null;
    if (this.title) {
      this.title.root.inert = false;
      this.title.focusChooseLesson();
    }
  }

  show(state: ScreenState): void {
    this.picker?.dispose();
    this.picker = null;
    this.title = null;
    this.current?.dispose();
    this.current = null;
    this.pause = null;
    const { parent, packTitle, actions } = this.options;

    switch (state.name) {
      case 'title': {
        const title = showTitleScreen(parent, {
          packTitle,
          onPlay: () => actions.play(),
          onSettings: () => actions.openSettings(),
          onChooseLesson: () => this.openPicker(),
        });
        this.title = title;
        this.current = title;
        if (this.pendingNotice !== undefined) {
          const notice = this.pendingNotice;
          this.pendingNotice = undefined;
          this.openPicker(notice);
        }
        break;
      }
      case 'settings':
        this.current = showSettingsScreen(parent, {
          settings: this.options.settings(),
          origin: state.returnTo,
          onChange: (settings) => actions.changeSettings(settings),
          onBack: () => actions.closeSettings(),
        });
        break;
      case 'paused': {
        const screen = showPauseScreen(parent, {
          onResume: () => {
            void actions.resume().then((locked) => {
              if (!locked && this.pause === screen) screen.setHint(RESUME_AGAIN_HINT);
            });
          },
          onRestart: () => actions.requestRestart(),
          onSettings: () => actions.openSettings(),
          onQuit: () => actions.quitToTitle(),
        });
        this.pause = screen;
        this.current = screen;
        break;
      }
      case 'confirmRestart':
        this.current = showConfirmRestartScreen(parent, {
          onRestart: () => actions.confirmRestart(),
          onKeepPlaying: () => actions.cancelRestart(),
        });
        break;
      case 'results': {
        // The report is built when the screen opens, from every answer in the session log (requirement 18.5).
        const report = actions.learningReport();
        this.current = showResultsScreen(parent, {
          model: buildResultsModel(report, {
            seanceUrl: this.options.seanceUrl,
            // A saved pack goes along by id, a bundled lesson (also the default one) by name, so the Séance Tutor opens the same lesson.
            remotePackId: this.options.remotePackId ?? this.options.currentLesson,
          }),
          reportText: reportToText(report),
          onPlayAgain: () => actions.playAgain(),
          onSeance: (href) => this.navigate(href),
        });
        break;
      }
      default:
        break;
    }
  }

  dispose(): void {
    this.picker?.dispose();
    this.picker = null;
    this.title = null;
    this.current?.dispose();
    this.current = null;
    this.pause = null;
  }
}
