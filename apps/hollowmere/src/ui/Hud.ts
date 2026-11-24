import { PALETTE_TOKENS, paletteHex } from '../render/palette';
import './hud.css';
import { type HudHook, hudHookSelector, ORDERS_CHECK, renderHudMarkup } from './hudMarkup';
import {
  BOSS_SEGMENTS,
  clampBossSegments,
  clampWax,
  formatScore,
  healthLabel,
  type HudState,
  MOCK_HUD_STATE,
  ordersDone,
  ordersProgressText,
  sameStrings,
  streakFillPercent,
  waxPercent,
} from './hudModel';

/** CSS variable name for a palette token, for example `--hlk-night-navy`. */
export function paletteCssVar(token: string): string {
  return `--hlk-${token}`;
}

/** A palette token as a CSS hex color, for example `#f28c28`. */
function cssHex(token: Parameters<typeof paletteHex>[0]): string {
  return `#${paletteHex(token).toString(16).padStart(6, '0')}`;
}

const NO_HINTS: readonly string[] = [];

/**
 * The HUD: plain HTML and CSS layered over the canvas. Everything lives under one
 * root element, so screenshot mode can hide the whole HUD with `setVisible(false)`.
 *
 * The markup is built once. The constructor keeps references to the `data-hud` hooks,
 * and every setter compares with the value it last wrote and returns early when it is
 * the same, so a per frame sync writes nothing and builds no strings (requirement 17.7).
 * Text from the pack is only ever set with `textContent`.
 */
export class Hud {
  readonly root: HTMLElement;

  private readonly ordersTitle: HTMLElement;
  private readonly ordersGoalRow: HTMLElement;
  private readonly ordersCheck: HTMLElement;
  private readonly ordersGoal: HTMLElement;
  private readonly ordersProgress: HTMLElement;
  private readonly ordersHints: HTMLElement;
  private readonly boss: HTMLElement;
  private readonly bossSegments: HTMLElement;
  private readonly questionScroll: HTMLElement;
  private readonly question: HTMLElement;
  private readonly rematch: HTMLElement;
  private readonly waxLabel: HTMLElement;
  private readonly waxBar: HTMLElement;
  private readonly waxFill: HTMLElement;
  private readonly streakCount: HTMLElement;
  private readonly streakFill: HTMLElement;
  private readonly score: HTMLElement;
  private readonly crosshair: HTMLElement;
  private readonly hitMarker: HTMLElement;
  private readonly subtitle: HTMLElement;
  /** The top center block (boss bar and question scroll), the anchor of a raised subtitle band. */
  private readonly top: HTMLElement;
  private readonly radio: HTMLElement;
  private readonly dim: HTMLElement;
  /** The ability row next to the streak meter, looked up once. Relaxed mode hides it (requirement 27.6). */
  private readonly abilities: HTMLElement;

  // The last written values. `undefined` means "never written", so the first call always writes.
  private lastTitle: string | undefined;
  private lastGoal: string | undefined;
  private lastDone: number | undefined;
  private lastQuota: number | undefined;
  private lastHints: readonly string[] | undefined;
  private lastPrompt: string | undefined;
  private lastRematch: boolean | undefined;
  private lastWax: number | undefined;
  private lastWaxPercent: number | undefined;
  private lastWaxLabel: string | undefined;
  private lastStreak: number | undefined;
  private lastStreakFill: number | undefined;
  private lastScore: number | undefined;
  private lastBoss: number | null | undefined;
  private lastCrosshair: boolean | undefined;
  private lastSubtitle: string | null | undefined;
  /** The hit marker starts hidden and the candle bar starts calm: the markup has `hidden` and no `is-flash` class. */
  private lastHitMarker = false;
  private lastWaxFlash = false;
  /** The veil starts off: the markup has no `is-dim` class. */
  private lastDim = false;
  /** The radio starts still: the markup has no `is-speaking` class. */
  private lastRadio = false;
  /** The subtitle band starts above the bottom center: no `is-subtitle-raised` class. */
  private lastRaised = false;
  /** The ability row starts shown: the markup has no `hidden` on it. */
  private lastAbilitiesHidden = false;

  constructor(parent: HTMLElement = document.body, state: HudState = MOCK_HUD_STATE) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'Heads up display');
    // Palette tokens become CSS variables, so the stylesheet never writes a color.
    for (const token of PALETTE_TOKENS) {
      this.root.style.setProperty(paletteCssVar(token), cssHex(token));
    }
    // The only innerHTML write: the skeleton, once. Everything after goes through the setters.
    this.root.innerHTML = renderHudMarkup(state);

    this.ordersTitle = this.hook('orders-title');
    this.ordersGoalRow = this.hook('orders-goal-row');
    this.ordersCheck = this.hook('orders-check');
    this.ordersGoal = this.hook('orders-goal');
    this.ordersProgress = this.hook('orders-progress');
    this.ordersHints = this.hook('orders-hints');
    this.boss = this.hook('boss');
    this.bossSegments = this.hook('boss-segments');
    this.questionScroll = this.hook('question-scroll');
    this.question = this.hook('question');
    this.rematch = this.hook('rematch');
    this.waxLabel = this.hook('wax-label');
    this.waxBar = this.hook('wax-bar');
    this.waxFill = this.hook('wax-fill');
    this.streakCount = this.hook('streak-count');
    this.streakFill = this.hook('streak-fill');
    this.score = this.hook('score');
    this.crosshair = this.hook('crosshair');
    this.hitMarker = this.hook('hit-marker');
    this.subtitle = this.hook('subtitle');
    const top = this.root.querySelector<HTMLElement>('.hud-top');
    if (!top) throw new Error('HUD markup is missing the top center block');
    this.top = top;
    const abilities = this.root.querySelector<HTMLElement>('.hud-abilities');
    if (!abilities) throw new Error('HUD markup is missing the ability row');
    this.abilities = abilities;
    this.radio = this.hook('radio');
    this.dim = this.hook('dim');

    // Seed the caches, so later calls with the same values return early.
    this.render(state);
    parent.appendChild(this.root);
  }

  private hook(name: HudHook): HTMLElement {
    const element = this.root.querySelector<HTMLElement>(hudHookSelector(name));
    if (!element) throw new Error(`HUD markup is missing the "${name}" hook`);
    return element;
  }

  /** Applies a whole state through the change only setters. Does not rebuild the markup. */
  render(state: HudState): void {
    const { orders } = state;
    this.setOrders(orders.title, orders.goal, orders.done, orders.quota, orders.hints);
    this.setQuestion(state.question.prompt, state.question.rematch);
    this.setWax(state.wax);
    this.setStreak(state.streak);
    this.setScore(state.score);
    this.setBoss(state.boss);
    this.setCrosshair(state.crosshair);
    this.setSubtitle(state.subtitle);
  }

  /** The orders box: title, zone goal with "2 of 3", and control hints (Zone 1). Empty hints hide the list. */
  setOrders(title: string, goal: string, done: number, quota: number, hints: readonly string[] = NO_HINTS): void {
    if (title !== this.lastTitle) {
      this.lastTitle = title;
      this.ordersTitle.textContent = title;
    }
    if (goal !== this.lastGoal) {
      this.lastGoal = goal;
      this.ordersGoal.textContent = goal;
    }
    if (done !== this.lastDone || quota !== this.lastQuota) {
      this.lastDone = done;
      this.lastQuota = quota;
      this.ordersProgress.textContent = ordersProgressText(done, quota);
      const isDone = ordersDone(done, quota);
      this.ordersGoalRow.classList.toggle('is-done', isDone);
      this.ordersCheck.textContent = isDone ? ORDERS_CHECK : '';
    }
    if (this.lastHints === undefined || !sameStrings(hints, this.lastHints)) {
      this.lastHints = hints;
      this.ordersHints.replaceChildren();
      for (const hint of hints) {
        const item = document.createElement('li');
        item.className = 'hud-hint';
        item.textContent = hint;
        this.ordersHints.appendChild(item);
      }
      this.ordersHints.hidden = hints.length === 0;
    }
  }

  /** The question scroll (a polite live region). An empty prompt hides the parchment. */
  setQuestion(prompt: string, rematch: boolean): void {
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      this.question.textContent = prompt;
      this.questionScroll.classList.toggle('is-empty', prompt === '');
    }
    if (rematch !== this.lastRematch) {
      this.lastRematch = rematch;
      this.rematch.hidden = !rematch;
    }
  }

  /** The candle: bar width from `waxPercent`, label from the kit `healthLabel`. */
  setWax(wax: number): void {
    if (Object.is(wax, this.lastWax)) return;
    this.lastWax = wax;
    const percent = waxPercent(wax);
    if (percent !== this.lastWaxPercent) {
      this.lastWaxPercent = percent;
      this.waxFill.style.width = `${percent}%`;
      this.waxBar.setAttribute('aria-valuenow', String(percent));
    }
    const label = healthLabel(clampWax(wax));
    if (label !== this.lastWaxLabel) {
      this.lastWaxLabel = label;
      this.waxLabel.textContent = label;
    }
  }

  /**
   * The streak meter: the count, and the bar filled by `streakFillPercent` (full at
   * `STREAK_FILL_MAX`). The bonus marker at `STREAK_BONUS_FROM` is static, set in the markup.
   */
  setStreak(streak: number): void {
    if (Object.is(streak, this.lastStreak)) return;
    this.lastStreak = streak;
    this.streakCount.textContent = String(streak);
    const percent = streakFillPercent(streak);
    if (percent !== this.lastStreakFill) {
      this.lastStreakFill = percent;
      this.streakFill.style.width = `${percent}%`;
    }
  }

  setScore(score: number): void {
    if (Object.is(score, this.lastScore)) return;
    this.lastScore = score;
    this.score.textContent = formatScore(score);
  }

  /** The Pumpkin Warden bar: segments left (0 to 3), or null to hide it. */
  setBoss(segmentsLeft: number | null): void {
    const left = segmentsLeft === null ? null : clampBossSegments(segmentsLeft);
    if (left === this.lastBoss) return;
    this.lastBoss = left;
    this.boss.hidden = left === null;
    if (left === null) return;
    const segments = this.bossSegments.children;
    for (let i = 0; i < BOSS_SEGMENTS && i < segments.length; i++) {
      segments[i]?.classList.toggle('is-broken', i >= left);
    }
    this.bossSegments.setAttribute('aria-valuenow', String(left));
  }

  setCrosshair(visible: boolean): void {
    if (visible === this.lastCrosshair) return;
    this.lastCrosshair = visible;
    this.crosshair.hidden = !visible;
  }

  /**
   * The hit marker at the crosshair (requirement 24.1). `Game` keeps it on for 0.15 s after a shot that hit something.
   * Change only: the `hidden` attribute is written when the value changes, never per frame.
   */
  setHitMarker(visible: boolean): void {
    if (visible === this.lastHitMarker) return;
    this.lastHitMarker = visible;
    this.hitMarker.hidden = !visible;
  }

  /**
   * The candle bar flash on wax loss (requirement 24.8): the `is-flash` class on the wax bar, on while `Game`
   * says so (0.4 s after wax was lost). Change only.
   */
  setWaxFlash(on: boolean): void {
    if (on === this.lastWaxFlash) return;
    this.lastWaxFlash = on;
    this.waxBar.classList.toggle('is-flash', on);
  }

  /** Hides or shows the ability row (requirement 27.6: Relaxed_Mode hides it). Change only: the `hidden` attribute. */
  setAbilitiesHidden(hidden: boolean): void {
    if (hidden === this.lastAbilitiesHidden) return;
    this.lastAbilitiesHidden = hidden;
    this.abilities.hidden = hidden;
  }

  /** The subtitle band above the bottom center. Null or empty hides it. */
  setSubtitle(text: string | null): void {
    const value = text === '' ? null : text;
    if (value === this.lastSubtitle) return;
    this.lastSubtitle = value;
    this.subtitle.textContent = value ?? '';
    this.subtitle.hidden = value === null;
  }

  /**
   * Moves the subtitle band under the question scroll while the explanation card is open, so the band never
   * covers the card (requirements 17.8, 25.7). Off puts it back above the bottom center. Change only: the
   * class is toggled and the scroll's bottom edge is read once per open, never per frame (requirement 17.7).
   * When the HUD has no layout (hidden, or a test DOM) the stylesheet's fallback offset applies.
   */
  setSubtitleRaised(raised: boolean): void {
    if (raised === this.lastRaised) return;
    this.lastRaised = raised;
    this.root.classList.toggle('is-subtitle-raised', raised);
    if (!raised) return;
    const bottom = this.top.getBoundingClientRect().bottom;
    if (bottom > 0) this.root.style.setProperty('--hud-subtitle-top', `${bottom}px`);
    else this.root.style.removeProperty('--hud-subtitle-top');
  }

  /** The radio icon at the bottom left pulses while Mortimer speaks (requirement 25.14). */
  setRadio(speaking: boolean): void {
    if (speaking === this.lastRadio) return;
    this.lastRadio = speaking;
    this.radio.classList.toggle('is-speaking', speaking);
  }

  /** The candle out veil over the world, under the HUD. It fades in and snaps off at the relight. */
  setDim(on: boolean): void {
    if (on === this.lastDim) return;
    this.lastDim = on;
    this.dim.classList.toggle('is-dim', on);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  /**
   * Shows only the subtitle band, above a full screen such as the results, so Mortimer's closing line
   * (requirement 25.6) is readable there. Has an effect while the HUD is visible.
   */
  setSubtitleOnly(on: boolean): void {
    this.root.classList.toggle('is-subtitle-only', on);
  }

  dispose(): void {
    this.root.remove();
  }
}
