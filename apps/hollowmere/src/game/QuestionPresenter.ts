// The question presenter (design 4, `QuestionPresenter.ts`). It maps the current question to one
// mechanic view and one anchor, shows the prompt on the world parchment and in the HUD
// Question_Scroll with the "Rematch" tag on a comeback (requirements 6.5, 7.7), and turns a hit on
// a mechanic's target into the kit response.
//
// Today it presents `multipleChoice` questions with the Answer Wisps. The rune altar (`numeric`),
// the candle row (`order`) and the spirit chains (`match`) join in tasks 19 to 22: each adds its view
// to `PresenterViews`, a case to `showMechanic`, `hideMechanic` and `onHit`, and its anchor to
// `PresentAnchor`. Until then those questions show their prompt and no mechanic.
//
// `present` runs on events (start of a run, after a burst or a card), never per frame.
import type { AnswerResponse, CurrentQuestion, QuestionType } from '@hlk/kit';
import { TargetKind } from '../rules/hitscan';
import { mixSeed } from '../rules/wispLayout';
import type { WispArea } from '../rules/wispPath';
import type { Hud } from '../ui/Hud';
import type { WispsShowOptions } from '../entities/Wisps';

export type Mechanic = 'wisps' | 'runeAltar' | 'candleRow' | 'spiritChains';

export const MECHANIC_FOR: Readonly<Record<QuestionType, Mechanic>> = {
  multipleChoice: 'wisps',
  numeric: 'runeAltar',
  order: 'candleRow',
  match: 'spiritChains',
};

/**
 * Where the mechanics of the current zone go (design 4: the anchor comes from the zone world).
 * The station anchors of the other mechanics are added with them.
 */
export interface PresentAnchor {
  /** The zone's wisp area. */
  readonly wispArea: WispArea;
  /** `ZONES[zone].wispMaxSpeed`. */
  readonly wispMaxSpeed: number;
}

/** The Answer Wisps as the presenter uses them (`entities/Wisps.ts`). */
export interface PresenterWisps {
  show(options: WispsShowOptions): void;
  hide(): void;
}

/** The world parchment (`entities/WorldScroll.ts`). */
export interface PresenterScroll {
  show(prompt: string, rematch: boolean): void;
  hide(): void;
}

export interface PresenterViews {
  readonly wisps: PresenterWisps;
  readonly scroll: PresenterScroll;
  readonly hud: Pick<Hud, 'setQuestion'>;
  /** The "High contrast answer signs" setting, read at each present. */
  readonly highContrast: () => boolean;
}

export class QuestionPresenter {
  private readonly views: PresenterViews;
  private runSeed = 0;
  /** Questions presented this run. Each gets its own drift seed, so a comeback does not repeat its layout. */
  private presented = 0;
  private shown: CurrentQuestion | null = null;
  private shownMechanic: Mechanic | null = null;

  constructor(views: PresenterViews) {
    this.views = views;
  }

  /** The question on screen, or null. */
  get current(): CurrentQuestion | null {
    return this.shown;
  }

  /** The mechanic on screen, or null. */
  get mechanic(): Mechanic | null {
    return this.shownMechanic;
  }

  /**
   * A new run (Play, confirmed restart, Play again): keeps the run seed for the app generator, so the
   * session generator is never touched (design 4), and clears everything shown.
   */
  begin(runSeed: number): void {
    this.runSeed = runSeed;
    this.presented = 0;
    this.clear();
  }

  /**
   * Shows `current`: hides the previous mechanic, sets the world parchment and the HUD scroll to the
   * prompt with the "Rematch" tag when `current.comeback` is true, and shows the mechanic of its type
   * at `anchor`. Null (no question) clears everything.
   */
  present(current: CurrentQuestion | null, anchor: PresentAnchor): void {
    this.hideMechanic();
    if (current === null) {
      this.clear();
      return;
    }
    const { question, comeback } = current;
    this.shown = current;
    // Both write the prompt as plain text: `textContent` in the HUD, `fillText` on the parchment.
    this.views.hud.setQuestion(question.prompt, comeback);
    this.views.scroll.show(question.prompt, comeback);
    const seed = mixSeed(this.runSeed, this.presented);
    this.presented += 1;

    const mechanic = MECHANIC_FOR[question.type];
    this.shownMechanic = mechanic;
    switch (question.type) {
      case 'multipleChoice':
        this.views.wisps.show({
          options: question.options,
          seed,
          area: anchor.wispArea,
          maxSpeed: anchor.wispMaxSpeed,
          highContrast: this.views.highContrast(),
        });
        break;
      case 'numeric':
      case 'order':
      case 'match':
        // Rune altar, candle row and spirit chains: tasks 19 to 22.
        break;
    }
  }

  /**
   * A shot or digit key hit target `kind` with reference `ref` (the `TargetSet` fields). Returns the
   * kit response when the hit completes an answer, else null. For the wisps the response is the
   * option index of the wisp that was hit (requirement 7.1). Reacting to the answer is up to `Game`.
   */
  onHit(kind: number, ref: number): AnswerResponse | null {
    const question = this.shown?.question;
    if (question === undefined) return null;
    switch (this.shownMechanic) {
      case 'wisps':
        if (kind !== TargetKind.Wisp || question.type !== 'multipleChoice') return null;
        return Number.isInteger(ref) && ref >= 0 && ref < question.options.length ? ref : null;
      default:
        return null;
    }
  }

  /** Hides the mechanic, the world parchment and the HUD prompt (title screen, end of a run). */
  clear(): void {
    this.hideMechanic();
    this.shown = null;
    this.views.scroll.hide();
    this.views.hud.setQuestion('', false);
  }

  private hideMechanic(): void {
    switch (this.shownMechanic) {
      case 'wisps':
        this.views.wisps.hide();
        break;
      default:
        break;
    }
    this.shownMechanic = null;
  }
}
