import { reportToText, type LearningReport } from '@hlk/kit';
import type { ScreenState } from '../../rules/screenFlow';
import type { Settings } from '../../rules/settings';
import { showConfirmRestartScreen } from './ConfirmRestartScreen';
import { showPauseScreen, type PauseScreen } from './PauseScreen';
import { buildResultsModel } from './resultsModel';
import { showResultsScreen } from './ResultsScreen';
import { showSettingsScreen } from './SettingsScreen';
import { showTitleScreen } from './TitleScreen';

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
  /** Leaves for the Séance Tutor. Defaults to `window.location.assign`. */
  readonly navigate?: (href: string) => void;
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

  constructor(private readonly options: MenusOptions) {}

  show(state: ScreenState): void {
    this.current?.dispose();
    this.current = null;
    this.pause = null;
    const { parent, packTitle, actions } = this.options;

    switch (state.name) {
      case 'title':
        this.current = showTitleScreen(parent, {
          packTitle,
          onPlay: () => actions.play(),
          onSettings: () => actions.openSettings(),
        });
        break;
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
        const navigate = this.options.navigate ?? ((href: string) => window.location.assign(href));
        this.current = showResultsScreen(parent, {
          model: buildResultsModel(report, {
            seanceUrl: this.options.seanceUrl,
            remotePackId: this.options.remotePackId,
          }),
          reportText: reportToText(report),
          onPlayAgain: () => actions.playAgain(),
          onSeance: navigate,
        });
        break;
      }
      default:
        break;
    }
  }

  dispose(): void {
    this.current?.dispose();
    this.current = null;
    this.pause = null;
  }
}
