import type { ScreenState } from '../../rules/screenFlow';
import type { Settings } from '../../rules/settings';
import { showConfirmRestartScreen } from './ConfirmRestartScreen';
import { showPauseScreen, type PauseScreen } from './PauseScreen';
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
}

export interface MenusOptions {
  readonly parent: HTMLElement;
  readonly packTitle: string;
  readonly actions: MenuActions;
  /** The current settings, read each time the settings screen opens. */
  readonly settings: () => Settings;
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
