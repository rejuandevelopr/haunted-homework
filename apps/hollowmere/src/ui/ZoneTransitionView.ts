// The "Zone complete" banner and the black fade of a zone change (requirements 12.5, 12.7), in the HUD layer.
// The fade is a CSS transition on one class, so the timeline (`rules/zoneTransition.ts`) only calls
// `setPhase` when the phase changes and nothing is written per frame. All text goes through `textContent`.
import { FADE_IN_SECONDS, FADE_OUT_SECONDS, type TransitionPhase } from '../rules/zoneTransition';

/** The heading of the banner. */
export const ZONE_COMPLETE_TEXT = 'Zone complete';

export class ZoneTransitionView {
  readonly banner: HTMLElement;
  readonly fade: HTMLElement;

  private readonly next: HTMLElement;
  private phase: TransitionPhase = 'idle';

  /** @param parent The HUD root, so the banner and the fade sit in the HUD layer and hide with it. */
  constructor(parent: HTMLElement) {
    this.banner = document.createElement('section');
    this.banner.className = 'hud-zone-banner';
    this.banner.hidden = true;
    // A polite status, so the zone change is read out without interrupting.
    this.banner.setAttribute('role', 'status');
    this.banner.setAttribute('aria-live', 'polite');

    const title = document.createElement('h2');
    title.className = 'hud-zone-banner-title';
    title.textContent = ZONE_COMPLETE_TEXT;
    this.next = document.createElement('p');
    this.next.className = 'hud-tag hud-zone-banner-next';
    this.banner.append(title, this.next);

    // After the banner in the markup, so the black covers it while the screen fades out.
    this.fade = document.createElement('div');
    this.fade.className = 'hud-fade';
    this.fade.setAttribute('aria-hidden', 'true');
    this.fade.style.setProperty('--hud-fade-out', `${FADE_OUT_SECONDS}s`);
    this.fade.style.setProperty('--hud-fade-in', `${FADE_IN_SECONDS}s`);

    parent.append(this.banner, this.fade);
  }

  /** The phase now shown. */
  get current(): TransitionPhase {
    return this.phase;
  }

  /** True while the banner or the black is up. */
  get active(): boolean {
    return this.phase !== 'idle';
  }

  /** Starts the show: the banner names the next zone (empty text hides the name tag). */
  show(nextZoneName: string): void {
    this.next.textContent = nextZoneName;
    this.next.hidden = nextZoneName === '';
    this.setPhase('banner');
  }

  /** Follows the timeline. Change only, so a repeated call writes nothing. */
  setPhase(phase: TransitionPhase): void {
    if (phase === this.phase) return;
    this.phase = phase;
    // The banner shows until the black covers it, and stays hidden while the screen comes back.
    this.banner.hidden = phase === 'idle' || phase === 'hold' || phase === 'fadeIn';
    // Black from the start of the fade out until the fade in starts. A held black stays black.
    const black = phase === 'fadeOut' || phase === 'hold';
    this.fade.classList.toggle('is-black', black);
    this.fade.classList.toggle('is-fading-in', phase === 'fadeIn');
  }

  /** Removes the banner and the fade at once (a new run). */
  reset(): void {
    this.phase = 'idle';
    this.banner.hidden = true;
    this.fade.classList.remove('is-black', 'is-fading-in');
  }

  dispose(): void {
    this.banner.remove();
    this.fade.remove();
  }
}
