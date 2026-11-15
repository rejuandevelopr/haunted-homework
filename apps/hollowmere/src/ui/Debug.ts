import { PALETTE_TOKENS, paletteHex } from '../render/palette';
import './debug.css';
import {
  DEBUG_REFRESH_SECONDS,
  FpsMeter,
  formatDrawCalls,
  formatFps,
  isOverBudget,
  screenshotFilename,
} from './debugModel';
import { paletteCssVar } from './Hud';

/** What the debug tools need from the renderer. */
export interface DebugSource {
  readonly canvas: HTMLCanvasElement;
  /** Draw calls of the last frame, across all passes. */
  readonly drawCalls: number;
}

/** What the debug tools need from the HUD. */
export interface DebugHud {
  setVisible(visible: boolean): void;
}

/**
 * Debug tools for the look test.
 *
 * - F3 toggles an overlay with the average fps and the draw calls of the last frame
 *   (the budget is under 300; the overlay turns red at or over it).
 * - P toggles screenshot mode. Entering it hides the HUD and the overlay and downloads
 *   a PNG of the next rendered frame. Pressing P again leaves the mode and brings the
 *   HUD and the overlay back, without a download. Pressing P once per shot is therefore
 *   "hide and capture", the second press is "show again".
 *
 * Call `endFrame` once per frame, right after the renderer has drawn. The PNG is read
 * from the canvas in that same task, before the browser presents the frame, so it
 * works without `preserveDrawingBuffer` (which would cost performance). `endFrame`
 * does not allocate unless it refreshes the text (4 times a second) or saves a shot.
 */
export class Debug {
  readonly root: HTMLElement;
  private readonly fpsText: HTMLElement;
  private readonly callsText: HTMLElement;
  private readonly meter = new FpsMeter();
  private readonly source: DebugSource;
  private readonly hud: DebugHud;
  private overlayOn = false;
  private screenshotMode = false;
  private capturePending = false;
  private sinceRefresh = 0;
  private lastCalls = -1;

  constructor(source: DebugSource, hud: DebugHud, parent: HTMLElement = document.body) {
    this.source = source;
    this.hud = hud;

    this.root = document.createElement('div');
    this.root.id = 'debug-overlay';
    this.root.setAttribute('role', 'status');
    this.root.setAttribute('aria-label', 'Performance');
    this.root.hidden = true;
    for (const token of PALETTE_TOKENS) {
      this.root.style.setProperty(paletteCssVar(token), `#${paletteHex(token).toString(16).padStart(6, '0')}`);
    }
    this.fpsText = document.createElement('span');
    this.callsText = document.createElement('span');
    this.root.append(this.fpsText, this.callsText);
    parent.appendChild(this.root);

    window.addEventListener('keydown', this.onKeyDown);
  }

  get overlayVisible(): boolean {
    return this.overlayOn && !this.screenshotMode;
  }

  get inScreenshotMode(): boolean {
    return this.screenshotMode;
  }

  toggleOverlay(): void {
    this.overlayOn = !this.overlayOn;
    this.syncOverlay();
    if (this.overlayOn) this.refreshText(true);
  }

  /** Enters screenshot mode (hide the HUD, queue a PNG) or leaves it (show the HUD again). */
  toggleScreenshotMode(): void {
    this.screenshotMode = !this.screenshotMode;
    this.capturePending = this.screenshotMode;
    this.hud.setVisible(!this.screenshotMode);
    this.syncOverlay();
  }

  /** Call once per frame after the renderer has drawn. */
  endFrame(deltaSeconds: number): void {
    this.meter.push(deltaSeconds);
    if (this.capturePending) {
      this.capturePending = false;
      this.savePng();
    }
    if (!this.overlayVisible) return;
    this.sinceRefresh += deltaSeconds;
    if (this.sinceRefresh >= DEBUG_REFRESH_SECONDS) this.refreshText(false);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.remove();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'F3') {
      // F3 is "find next" in browsers.
      event.preventDefault();
      this.toggleOverlay();
    } else if (event.code === 'KeyP') {
      this.toggleScreenshotMode();
    }
  };

  private syncOverlay(): void {
    this.root.hidden = !this.overlayVisible;
  }

  private refreshText(force: boolean): void {
    this.sinceRefresh = 0;
    const calls = this.source.drawCalls;
    this.fpsText.textContent = formatFps(this.meter.fps);
    if (force || calls !== this.lastCalls) {
      this.lastCalls = calls;
      this.callsText.textContent = formatDrawCalls(calls);
      this.root.classList.toggle('is-over-budget', isOverBudget(calls));
    }
  }

  /** Reads the canvas now (it still holds the frame that was just drawn) and downloads it. */
  private savePng(): void {
    const name = screenshotFilename(new Date());
    this.source.canvas.toBlob((blob) => {
      if (!blob) {
        console.warn('Screenshot failed: the canvas gave no image.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Give the browser a moment to start the download before the URL goes away.
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, 'image/png');
  }
}
