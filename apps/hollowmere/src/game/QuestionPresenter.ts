// The question presenter (design 4, `QuestionPresenter.ts`). It maps the current question to one
// mechanic view and one anchor, shows the prompt on the world parchment and in the HUD
// Question_Scroll with the "Rematch" tag on a comeback (requirements 6.5, 7.7), and turns a hit or a key
// on a mechanic into the kit response.
//
// The four mechanics (`MECHANIC_FOR`, the question type mapping of game-design.md, requirement 9.10):
//   multipleChoice -> Answer Wisps (shoot the right one)
//   numeric        -> rune altar (type the answer on the stone keypad)
//   order          -> candle row (shoot the candles in the right order)
//   match          -> spirit chains (shoot a left spirit, then its right spirit)
//
// Every zone has one station anchor per mechanic, so any type can appear anywhere: a fallback question gets
// the mechanic of its own type in the current zone (requirement 9.10), and its correct answer counts toward
// the zone quota like any other (requirement 9.11, `rules/progress.applyAnswer` never looks at the type).
//
// The puzzles are edits until they are complete. A shot on a candle or a spirit, or a typed key, changes
// the puzzle object (`rules/orderPuzzle`, `rules/matchPuzzle`, `rules/numericEntry`) and sends nothing. Only a
// complete response is returned to `Game`, which gives it to the kit through the one answer path every type
// shares. The presenter never decides correctness. A numeric answer goes to the kit as typed text, unchanged.
// After a complete response the puzzle is locked until the next question is presented (or `resetPuzzle`
// runs after a wrong answer), so a shot during the burst cannot send a second answer.
//
// `present` runs on events (start of a run, after a burst or a card), never per frame. `update`, `writeTargets`,
// `onHit` and `onKey` run in the frame or on a key and allocate nothing, except a puzzle edit, which builds one
// small immutable puzzle state.
import type { AnswerResponse, CurrentQuestion, QuestionType } from '@hlk/kit';
import type { MatchSpirits } from '../entities/MatchSpirits';
import type { OrderCandles } from '../entities/OrderCandles';
import type { RuneAltar } from '../entities/RuneAltar';
import type { WispsShowOptions } from '../entities/Wisps';
import type { Vec3 } from '../level/layout';
import { TargetKind, type TargetSet } from '../rules/hitscan';
import {
  createMatchPuzzle,
  matchResponse,
  resetMatchPuzzle,
  shootLeft,
  shootRight,
  type MatchPair,
  type MatchPuzzle,
} from '../rules/matchPuzzle';
import { createNumericEntry, numericResponse, resetNumericEntry, typeKey, type NumericEntry } from '../rules/numericEntry';
import { createOrderPuzzle, orderResponse, resetOrderPuzzle, shootCandle, type OrderPuzzle } from '../rules/orderPuzzle';
import { rightOrderFor } from '../rules/spiritOrder';
import { mixSeed } from '../rules/wispLayout';
import type { WispArea } from '../rules/wispPath';
import type { Hud } from '../ui/Hud';

export type Mechanic = 'wisps' | 'runeAltar' | 'candleRow' | 'spiritChains';

export const MECHANIC_FOR: Readonly<Record<QuestionType, Mechanic>> = {
  multipleChoice: 'wisps',
  numeric: 'runeAltar',
  order: 'candleRow',
  match: 'spiritChains',
};

/** Where the three non wisp mechanics stand: the ground point of each (`ZoneWorldDef.stationAnchors`). */
export type StationAnchors = Readonly<Record<'runeAltar' | 'candleRow' | 'spiritChains', Vec3>>;

/**
 * Where the mechanics of the current zone go (design 4: the anchor comes from the zone world). Every
 * zone has one anchor per mechanic, which is the whole of the fallback placement rule (requirement 9.10).
 */
export interface PresentAnchor {
  /** The zone's wisp area. */
  readonly wispArea: WispArea;
  /** `ZONES[zone].wispMaxSpeed`. */
  readonly wispMaxSpeed: number;
  /** The station anchors of the zone. The candle row, the spirit chains and the altar face +Z (the player looks along -Z). */
  readonly stations: StationAnchors;
  /**
   * True when the rune altar is part of the zone layout (the Crypt): the portable body is then hidden
   * and only the keypad face and the slate show. Default false: a small portable altar stands at the anchor.
   */
  readonly altarInLayout?: boolean;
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

/** The rune altar as the presenter uses it (`entities/RuneAltar.ts`). */
export type PresenterAltar = Pick<
  RuneAltar,
  'placeAt' | 'setPortable' | 'show' | 'hide' | 'setText' | 'press' | 'clear' | 'update'
>;

/** The candle row as the presenter uses it (`entities/OrderCandles.ts`). */
export type PresenterCandles = Pick<
  OrderCandles,
  'placeAt' | 'show' | 'hide' | 'setLit' | 'reset' | 'update' | 'writeTargets'
>;

/** The spirit chains as the presenter uses them (`entities/MatchSpirits.ts`). */
export type PresenterSpirits = Pick<
  MatchSpirits,
  'placeAt' | 'show' | 'hide' | 'setPuzzle' | 'reset' | 'update' | 'writeTargets'
>;

export interface PresenterViews {
  readonly wisps: PresenterWisps;
  readonly altar: PresenterAltar;
  readonly candles: PresenterCandles;
  readonly spirits: PresenterSpirits;
  readonly scroll: PresenterScroll;
  readonly hud: Pick<Hud, 'setQuestion'>;
  /** The "High contrast answer signs" setting, read at each present. */
  readonly highContrast: () => boolean;
}

/** A world point the burst of a correct answer or the puff of a wrong one is drawn at. A three.js `Vector3` fits. */
export interface PresentPoint {
  x: number;
  y: number;
  z: number;
}

/** Height above the station anchor of the middle of each mechanic, for the burst and the puff. */
const FOCUS_HEIGHT = { runeAltar: 1.4, candleRow: 1.5, spiritChains: 2.25 } as const;

export class QuestionPresenter {
  private readonly views: PresenterViews;
  private runSeed = 0;
  /** Questions presented this run. Each gets its own drift seed, so a comeback does not repeat its layout. */
  private presented = 0;
  private shown: CurrentQuestion | null = null;
  private shownMechanic: Mechanic | null = null;

  /** The puzzle objects of the question on screen (only the one of `shownMechanic` is live). */
  private numeric: NumericEntry = createNumericEntry();
  private order: OrderPuzzle = createOrderPuzzle(0);
  private match: MatchPuzzle = createMatchPuzzle(0);
  private matchPairs: readonly MatchPair[] = [];
  /** True from the moment a complete response was returned until the next present or a reset. */
  private locked = false;
  /** The middle of the puzzle on screen, for `answerPoint`. */
  private focusX = 0;
  private focusY = 0;
  private focusZ = 0;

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
   * True while typing reaches the rune altar: the altar is on screen and no complete answer is waiting for
   * the kit. `Game` asks this for the input router, so digits and Space type on the keypad exactly then, and
   * fire or pick a target at every other time.
   */
  get typing(): boolean {
    return this.shownMechanic === 'runeAltar' && !this.locked;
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
   * at `anchor` (the wisp area, or the zone's station anchor). Null (no question) clears everything.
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
    const highContrast = this.views.highContrast();
    switch (question.type) {
      case 'multipleChoice':
        this.views.wisps.show({
          options: question.options,
          seed,
          area: anchor.wispArea,
          maxSpeed: anchor.wispMaxSpeed,
          highContrast,
        });
        break;
      case 'numeric': {
        const [x, y, z] = anchor.stations.runeAltar;
        this.setFocus(x, y + FOCUS_HEIGHT.runeAltar, z);
        this.numeric = createNumericEntry();
        const altar = this.views.altar;
        altar.clear();
        altar.placeAt(x, y, z);
        altar.setPortable(anchor.altarInLayout !== true);
        altar.show();
        break;
      }
      case 'order': {
        const [x, y, z] = anchor.stations.candleRow;
        this.setFocus(x, y + FOCUS_HEIGHT.candleRow, z);
        this.order = createOrderPuzzle(question.items.length);
        this.views.candles.placeAt(x, y, z);
        this.views.candles.show({ items: question.items, highContrast });
        break;
      }
      case 'match': {
        const [x, y, z] = anchor.stations.spiritChains;
        this.setFocus(x, y + FOCUS_HEIGHT.spiritChains, z);
        this.match = createMatchPuzzle(question.pairs.length);
        this.matchPairs = question.pairs;
        this.views.spirits.placeAt(x, y, z);
        // The right spirits stand in an order shuffled with the app generator, never the pack order.
        this.views.spirits.show({ pairs: question.pairs, rightOrder: rightOrderFor(seed, question.pairs.length), highContrast });
        break;
      }
    }
  }

  /**
   * A shot or digit key hit target `kind` with reference `ref` (the `TargetSet` fields). Returns the
   * kit response when the hit completes an answer, else null. For the wisps the response is the
   * option index of the wisp that was hit (requirement 7.1). For a puzzle the hit only edits the puzzle
   * (light or put out a candle, select, bind or release a spirit), and the response is the whole lighting
   * order or the whole left to right mapping once it is complete (requirements 9.4, 9.6, 9.7). Reacting to
   * the answer is up to `Game`.
   */
  onHit(kind: number, ref: number): AnswerResponse | null {
    const question = this.shown?.question;
    if (question === undefined) return null;
    switch (this.shownMechanic) {
      case 'wisps':
        if (kind !== TargetKind.Wisp || question.type !== 'multipleChoice') return null;
        return Number.isInteger(ref) && ref >= 0 && ref < question.options.length ? ref : null;
      case 'candleRow': {
        if (this.locked || kind !== TargetKind.Candle) return null;
        const next = shootCandle(this.order, ref);
        if (next === this.order) return null;
        this.order = next;
        this.views.candles.setLit(next.lit);
        return this.complete(orderResponse(next));
      }
      case 'spiritChains': {
        if (this.locked) return null;
        let next: MatchPuzzle;
        if (kind === TargetKind.LeftSpirit) next = shootLeft(this.match, ref);
        else if (kind === TargetKind.RightSpirit) next = shootRight(this.match, ref);
        else return null;
        if (next === this.match) return null;
        this.match = next;
        this.views.spirits.setPuzzle(next);
        return this.complete(matchResponse(next, this.matchPairs));
      }
      default:
        return null;
    }
  }

  /**
   * A key for the rune altar (requirements 9.1, 9.2): a digit, "/", ".", a space, "Backspace" or "Enter"
   * (a `KeyboardEvent.key` value). The key lights its rune and the text on the slate follows
   * `rules/numericEntry`. Enter on a text that is not empty or spaces only returns that text, unchanged,
   * as the kit response, and the kit parses it. Every other key, and every key while no altar is on
   * screen or an answer is waiting, returns null.
   */
  onKey(key: string): AnswerResponse | null {
    if (this.shownMechanic !== 'runeAltar' || this.locked) return null;
    const altar = this.views.altar;
    altar.press(key);
    const next = typeKey(this.numeric, key);
    if (next === this.numeric) return null;
    this.numeric = next;
    altar.setText(next.text);
    return this.complete(numericResponse(next));
  }

  /**
   * Puts the puzzle objects back to their start after a wrong answer (requirement 9.8): every candle out,
   * every chain released and nothing selected, the slate empty. Wisps have nothing to reset. The puzzle
   * accepts hits again. Game shows the Explanation_Card for every type (requirement 8.10).
   */
  resetPuzzle(): void {
    switch (this.shownMechanic) {
      case 'runeAltar':
        this.numeric = resetNumericEntry(this.numeric);
        this.views.altar.clear();
        break;
      case 'candleRow':
        this.order = resetOrderPuzzle(this.order);
        this.views.candles.reset();
        this.views.candles.setLit(this.order.lit);
        break;
      case 'spiritChains':
        this.match = resetMatchPuzzle(this.match);
        this.views.spirits.reset();
        this.views.spirits.setPuzzle(this.match);
        break;
      default:
        break;
    }
    this.locked = false;
  }

  /** Steps the puzzle views on simulation time: the lit rune, the flames, the pulse and the chains. Allocation free. */
  update(simDt: number): void {
    switch (this.shownMechanic) {
      case 'runeAltar':
        this.views.altar.update(simDt);
        break;
      case 'candleRow':
        this.views.candles.update(simDt);
        break;
      case 'spiritChains':
        this.views.spirits.update(simDt);
        break;
      default:
        break;
    }
  }

  /** Appends the hit spheres of the candles or the spirits on screen to the target set. Allocation free. */
  writeTargets(targets: TargetSet): void {
    switch (this.shownMechanic) {
      case 'candleRow':
        this.views.candles.writeTargets(targets);
        break;
      case 'spiritChains':
        this.views.spirits.writeTargets(targets);
        break;
      default:
        break;
    }
  }

  /**
   * Writes the middle of the puzzle on screen to `out`, where the burst of a correct answer and the puff of
   * a wrong one are drawn. False for the wisps (they know where the shot wisp was) and when nothing is shown.
   */
  answerPoint(out: PresentPoint): boolean {
    switch (this.shownMechanic) {
      case 'runeAltar':
      case 'candleRow':
      case 'spiritChains':
        out.x = this.focusX;
        out.y = this.focusY;
        out.z = this.focusZ;
        return true;
      default:
        return false;
    }
  }

  /** Hides the mechanic, the world parchment and the HUD prompt (title screen, end of a run). */
  clear(): void {
    this.hideMechanic();
    this.shown = null;
    this.views.scroll.hide();
    this.views.hud.setQuestion('', false);
  }

  /** Locks the puzzle when `response` is complete and returns it. A null response (an edit) changes nothing. */
  private complete(response: AnswerResponse | null): AnswerResponse | null {
    if (response !== null) this.locked = true;
    return response;
  }

  private setFocus(x: number, y: number, z: number): void {
    this.focusX = x;
    this.focusY = y;
    this.focusZ = z;
  }

  private hideMechanic(): void {
    switch (this.shownMechanic) {
      case 'wisps':
        this.views.wisps.hide();
        break;
      case 'runeAltar':
        this.views.altar.hide();
        this.views.altar.clear();
        break;
      case 'candleRow':
        this.views.candles.hide();
        break;
      case 'spiritChains':
        this.views.spirits.hide();
        break;
      default:
        break;
    }
    this.shownMechanic = null;
    this.locked = false;
    this.numeric = createNumericEntry();
    this.order = createOrderPuzzle(0);
    this.match = createMatchPuzzle(0);
    this.matchPairs = [];
  }
}
