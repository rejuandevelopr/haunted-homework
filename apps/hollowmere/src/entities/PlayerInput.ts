import type { PlayerController } from './PlayerController';
import { LOOK_SENSITIVITY, MOVE_KEYS, moveAxes, type Vec2 } from './playerMath';

export interface PlayerInputOptions {
  /** Radians per pixel. Default `LOOK_SENSITIVITY`. */
  sensitivity?: number;
  /** Called when the pointer gets locked or released (Esc). */
  onLockChange?: (locked: boolean) => void;
}

/** Some browsers report a huge one frame jump when the lock starts. Larger moves are ignored. */
const MAX_LOOK_JUMP = 300;

/** How long an older browser, which gives no promise, may take to lock or fail. */
const LOCK_WAIT_MS = 500;

const MOVE_CODES: ReadonlySet<string> = new Set(Object.values(MOVE_KEYS));

/**
 * Browser input for the player: WASD to walk and the mouse to look through pointer
 * lock. Click the element to lock, Esc to release. Walking works without the lock,
 * so the keyboard alone is enough to move around.
 */
export class PlayerInput {
  private readonly held = new Set<string>();
  private readonly axes: Vec2 = { x: 0, z: 0 };
  private sensitivity: number;
  private locked = false;

  constructor(
    private readonly player: PlayerController,
    private readonly element: HTMLElement,
    private readonly options: PlayerInputOptions = {},
  ) {
    this.sensitivity = options.sensitivity ?? LOOK_SENSITIVITY;
    element.addEventListener('click', this.onClick);
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  get isLocked(): boolean {
    return this.locked;
  }

  /** False when the browser has no pointer lock. Aiming then uses the arrow keys and digit keys. */
  get lockSupported(): boolean {
    return typeof this.element.requestPointerLock === 'function';
  }

  setSensitivity(radiansPerPixel: number): void {
    this.sensitivity = radiansPerPixel;
  }

  /**
   * Asks for the pointer lock. Call it from a click or key handler: browsers refuse it otherwise.
   * Resolves true when the pointer is locked, and false when the browser refuses (a re-lock right after Esc,
   * the user cancels, a frame policy) or has no pointer lock. Never rejects.
   */
  requestLock(): Promise<boolean> {
    if (this.locked) return Promise.resolve(true);
    if (!this.lockSupported) return Promise.resolve(false);
    try {
      const request: unknown = this.element.requestPointerLock();
      if (request instanceof Promise) {
        return request.then(
          () => document.pointerLockElement === this.element,
          () => false,
        );
      }
    } catch {
      return Promise.resolve(false);
    }
    // Older browsers return nothing: wait for the lock change or the error event, for at most half a second.
    return new Promise<boolean>((resolve) => {
      const done = (): void => {
        window.clearTimeout(timer);
        document.removeEventListener('pointerlockchange', done);
        document.removeEventListener('pointerlockerror', done);
        resolve(document.pointerLockElement === this.element);
      };
      const timer = window.setTimeout(done, LOCK_WAIT_MS);
      document.addEventListener('pointerlockchange', done);
      document.addEventListener('pointerlockerror', done);
    });
  }

  /** Gives the mouse back (menus need a cursor). Does nothing when the pointer is not locked. */
  releaseLock(): void {
    if (document.pointerLockElement === this.element) document.exitPointerLock();
  }

  dispose(): void {
    this.element.removeEventListener('click', this.onClick);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    if (document.pointerLockElement === this.element) document.exitPointerLock();
    this.held.clear();
    this.player.setMoveInput(0, 0);
  }

  private sendMove(): void {
    moveAxes(this.held, this.axes);
    this.player.setMoveInput(this.axes.x, this.axes.z);
  }

  private readonly onClick = (): void => {
    if (document.pointerLockElement === this.element) return;
    // Older browsers return nothing, newer ones a promise that rejects if the user cancels.
    const request: unknown = this.element.requestPointerLock();
    if (request instanceof Promise) request.catch(() => undefined);
  };

  private readonly onLockChange = (): void => {
    this.locked = document.pointerLockElement === this.element;
    this.options.onLockChange?.(this.locked);
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (!this.locked) return;
    if (Math.abs(event.movementX) > MAX_LOOK_JUMP || Math.abs(event.movementY) > MAX_LOOK_JUMP) return;
    this.player.look(event.movementX, event.movementY, this.sensitivity);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!MOVE_CODES.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
    this.held.add(event.code);
    this.sendMove();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (!this.held.delete(event.code)) return;
    this.sendMove();
  };

  private readonly onBlur = (): void => {
    this.held.clear();
    this.sendMove();
  };
}
