// The "VICTORY!" banner of the end of the level (requirements 16.9 and 16.10), in the HUD layer. It shows when the
// Pumpkin Warden bursts into candy and stays for the 4 seconds of the victory screen. All text goes through
// `textContent`.

/** The heading of the banner. */
export const VICTORY_TEXT = 'VICTORY!';
/** The tag under the heading. */
export const VICTORY_TAG = 'The Pumpkin Warden is candy';

export class VictoryView {
  readonly banner: HTMLElement;

  /** @param parent The HUD root, so the banner sits in the HUD layer and hides with it. */
  constructor(parent: HTMLElement) {
    this.banner = document.createElement('section');
    this.banner.className = 'hud-victory';
    this.banner.hidden = true;
    // A polite status, so the end of the fight is read out without interrupting.
    this.banner.setAttribute('role', 'status');
    this.banner.setAttribute('aria-live', 'polite');

    const title = document.createElement('h2');
    title.className = 'hud-victory-title';
    title.textContent = VICTORY_TEXT;
    const tag = document.createElement('p');
    tag.className = 'hud-tag hud-victory-tag';
    tag.textContent = VICTORY_TAG;
    this.banner.append(title, tag);
    parent.append(this.banner);
  }

  /** True while the banner is up. */
  get visible(): boolean {
    return !this.banner.hidden;
  }

  show(): void {
    this.banner.hidden = false;
  }

  /** Removes the banner at once (a new run). */
  reset(): void {
    this.banner.hidden = true;
  }

  dispose(): void {
    this.banner.remove();
  }
}
