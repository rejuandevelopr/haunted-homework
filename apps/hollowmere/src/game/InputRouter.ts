// One router for every key and click (design section 4, routing table). Each event goes to the
// handler of the current screen only, so one press can never fire a shot and dismiss the card.
// This file reads no `window` or `document` at load time: `attach` gets them as arguments.
import type { ScreenName } from '../rules/screenFlow';

/** The parts of a `KeyboardEvent` the router reads. */
export interface RoutedKeyEvent {
  readonly code: string;
  readonly key: string;
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  preventDefault(): void;
}

/** The parts of a `MouseEvent` the router reads. */
export interface RoutedMouseEvent {
  /** 0 is the left button. */
  readonly button: number;
  preventDefault(): void;
}

/** What the router needs to know and can ask `Game` to do. */
export interface InputRouterHost {
  /** The current screen. Read for every event. */
  screen(): ScreenName;
  /** True while the pointer is locked. Escape pauses only without the lock (a locked Escape arrives as a lock change). */
  pointerLocked(): boolean;
  /** True while the current question is a numeric one: digits and Space then type on the rune keypad. */
  numericQuestion(): boolean;
  /** Left click or Space in play. Never called for a repeated key. */
  onFire(): void;
  /** Digit 1 to 8 in play: the Nth answer target from the left. */
  onDigit(n: number): void;
  /** A keypad key in play with a numeric question: a digit, `/`, `.`, a space, `Backspace` or `Enter`. */
  onKeypad(key: string): void;
  /** Any key or click while the explanation card is shown. `Game` asks the card lock whether it may close. */
  onCardDismiss(): void;
  /** Escape without lock, window blur, hidden tab or lost pointer lock, in play or on the card. */
  onPause(): void;
  /** Escape on the pause screen: back into play without asking for the pointer lock (a key press cannot get it). */
  onResume(): void;
}

const ESCAPE = 'Escape';
const SPACE = 'Space';
const ARROW_LEFT = 'ArrowLeft';
const ARROW_RIGHT = 'ArrowRight';
const ARROW_UP = 'ArrowUp';
const ARROW_DOWN = 'ArrowDown';

/** Screens where the pointer lock belongs to play. */
function isPlayScreen(screen: ScreenName): boolean {
  return screen === 'playing' || screen === 'explanation';
}

/** `Digit1` to `Digit8` as 1 to 8, or 0 for any other code. */
function digitOf(code: string): number {
  if (code.length !== 6 || !code.startsWith('Digit')) return 0;
  const n = code.charCodeAt(5) - 48;
  return n >= 1 && n <= 8 ? n : 0;
}

/** The rune keypad key for a key event, or null. */
function keypadKeyOf(event: RoutedKeyEvent): string | null {
  const { key } = event;
  if (key === 'Backspace' || key === 'Enter') return key;
  if (key.length !== 1) return null;
  if ((key >= '0' && key <= '9') || key === '/' || key === '.' || key === ' ') return key;
  return null;
}

export class InputRouter {
  /** Held arrow keys. Positive yaw turns left, positive pitch looks up. */
  private left = false;
  private right = false;
  private up = false;
  private down = false;

  constructor(private readonly host: InputRouterHost) {}

  /** Turn input for the player, -1, 0 or +1: arrow left minus arrow right. */
  get turnYaw(): number {
    return (this.left ? 1 : 0) - (this.right ? 1 : 0);
  }

  /** Look input for the player, -1, 0 or +1: arrow up minus arrow down. */
  get turnPitch(): number {
    return (this.up ? 1 : 0) - (this.down ? 1 : 0);
  }

  keyDown(event: RoutedKeyEvent): void {
    const screen = this.host.screen();

    if (screen === 'explanation') {
      // Every key is consumed here, so it can never reach a shot (requirement 8.8).
      event.preventDefault();
      if (event.code === ESCAPE) {
        if (!this.host.pointerLocked()) this.host.onPause();
        return;
      }
      // A key held down while the card appears repeats: only a fresh press dismisses.
      if (!event.repeat) this.host.onCardDismiss();
      return;
    }

    if (screen === 'paused') {
      if (event.code === ESCAPE && !event.repeat) {
        event.preventDefault();
        this.host.onResume();
      }
      return;
    }

    if (screen !== 'playing') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.code === ESCAPE) {
      event.preventDefault();
      if (!this.host.pointerLocked()) this.host.onPause();
      return;
    }

    if (this.setArrow(event.code, true)) {
      event.preventDefault();
      return;
    }

    if (this.host.numericQuestion()) {
      const key = keypadKeyOf(event);
      if (key !== null) {
        event.preventDefault();
        // Only Backspace repeats while held.
        if (!event.repeat || key === 'Backspace') this.host.onKeypad(key);
        return;
      }
    }

    if (event.code === SPACE) {
      event.preventDefault();
      if (!event.repeat) this.host.onFire();
      return;
    }

    const digit = digitOf(event.code);
    if (digit > 0) {
      event.preventDefault();
      if (!event.repeat) this.host.onDigit(digit);
    }
  }

  keyUp(event: Pick<RoutedKeyEvent, 'code'>): void {
    this.setArrow(event.code, false);
  }

  mouseDown(event: RoutedMouseEvent): void {
    const screen = this.host.screen();
    if (screen === 'explanation') {
      event.preventDefault();
      this.host.onCardDismiss();
      return;
    }
    if (screen === 'playing' && event.button === 0) this.host.onFire();
  }

  /** The window lost focus. */
  blur(): void {
    this.releaseArrows();
    if (isPlayScreen(this.host.screen())) this.host.onPause();
  }

  /** The tab was hidden. */
  hidden(): void {
    this.blur();
  }

  /** The pointer lock changed. A lost lock pauses play. */
  lockChanged(locked: boolean): void {
    if (!locked && isPlayScreen(this.host.screen())) this.host.onPause();
  }

  /**
   * Listens on the window (key and mouse input, blur) and the document (hidden tab).
   * Mouse presses on buttons, links and form fields are left to the menus.
   * @returns A function that removes every listener.
   */
  attach(win: Window, doc: Document): () => void {
    const onKeyDown = (event: KeyboardEvent): void => this.keyDown(event);
    const onKeyUp = (event: KeyboardEvent): void => this.keyUp(event);
    const onMouseDown = (event: MouseEvent): void => {
      const target = event.target;
      if (target instanceof Element && target.closest('button, a, input, select, textarea')) return;
      this.mouseDown(event);
    };
    const onBlur = (): void => this.blur();
    const onVisibility = (): void => {
      if (doc.visibilityState === 'hidden') this.hidden();
    };
    win.addEventListener('keydown', onKeyDown);
    win.addEventListener('keyup', onKeyUp);
    win.addEventListener('mousedown', onMouseDown);
    win.addEventListener('blur', onBlur);
    doc.addEventListener('visibilitychange', onVisibility);
    return () => {
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('mousedown', onMouseDown);
      win.removeEventListener('blur', onBlur);
      doc.removeEventListener('visibilitychange', onVisibility);
      this.releaseArrows();
    };
  }

  /** Sets or clears one arrow key. Returns true when the code is an arrow key. */
  private setArrow(code: string, held: boolean): boolean {
    switch (code) {
      case ARROW_LEFT:
        this.left = held;
        return true;
      case ARROW_RIGHT:
        this.right = held;
        return true;
      case ARROW_UP:
        this.up = held;
        return true;
      case ARROW_DOWN:
        this.down = held;
        return true;
      default:
        return false;
    }
  }

  private releaseArrows(): void {
    this.left = false;
    this.right = false;
    this.up = false;
    this.down = false;
  }
}
