import { checkAnswer, validatePack, type CurrentQuestion, type Question, type QuestionPack } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import type { WispsShowOptions } from '../entities/Wisps';
import type { MatchSpiritsShowOptions } from '../entities/MatchSpirits';
import type { OrderCandlesShowOptions } from '../entities/OrderCandles';
import { createTargetSet, TargetKind } from '../rules/hitscan';
import { ZONES } from '../rules/zones';
import { MECHANIC_FOR, QuestionPresenter, type PresentAnchor, type StationAnchors } from './QuestionPresenter';
import { SessionHost } from './SessionHost';
import { presentAnchorFor } from './zoneAnchors';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const pack: QuestionPack = validated.pack;

const STATIONS: StationAnchors = { runeAltar: [1.2, 0, 4], candleRow: [0, 0, 5], spiritChains: [-0.5, 0, 6] };
const ANCHOR: PresentAnchor = {
  wispArea: { x: 0, z: 11, halfWidth: 3.9, halfDepth: 0.5, y: 1.4 },
  wispMaxSpeed: 0.5,
  stations: STATIONS,
};

interface Seen {
  wisps: WispsShowOptions[];
  wispHides: number;
  scroll: [string, boolean][];
  scrollHides: number;
  hud: [string, boolean][];
  /** Ordered log of the puzzle views, for example "altar.show". */
  calls: string[];
  altarPlaced: number[][];
  altarPortable: boolean[];
  altarText: string[];
  altarPressed: string[];
  candles: OrderCandlesShowOptions[];
  candleLit: (readonly number[])[];
  spirits: MatchSpiritsShowOptions[];
  spiritPuzzles: { selectedLeft: number | null; boundRight: readonly (number | null)[] }[];
}

function make(highContrast = false): { presenter: QuestionPresenter; seen: Seen } {
  const seen: Seen = {
    wisps: [],
    wispHides: 0,
    scroll: [],
    scrollHides: 0,
    hud: [],
    calls: [],
    altarPlaced: [],
    altarPortable: [],
    altarText: [],
    altarPressed: [],
    candles: [],
    candleLit: [],
    spirits: [],
    spiritPuzzles: [],
  };
  const presenter = new QuestionPresenter({
    wisps: {
      show: (options) => seen.wisps.push(options),
      hide: () => {
        seen.wispHides += 1;
      },
    },
    altar: {
      placeAt: (x, y, z) => seen.altarPlaced.push([x, y, z]),
      setPortable: (portable) => seen.altarPortable.push(portable),
      show: () => seen.calls.push('altar.show'),
      hide: () => seen.calls.push('altar.hide'),
      setText: (text) => seen.altarText.push(text),
      press: (key) => {
        seen.altarPressed.push(key);
        return true;
      },
      clear: () => seen.calls.push('altar.clear'),
      update: () => seen.calls.push('altar.update'),
    },
    candles: {
      placeAt: (x, y, z) => seen.calls.push('candles.placeAt ' + x + ' ' + y + ' ' + z),
      show: (options) => {
        seen.calls.push('candles.show');
        seen.candles.push(options);
      },
      hide: () => seen.calls.push('candles.hide'),
      setLit: (lit) => seen.candleLit.push(lit),
      reset: () => {
        seen.calls.push('candles.reset');
        return true;
      },
      update: () => seen.calls.push('candles.update'),
      writeTargets: () => seen.calls.push('candles.writeTargets'),
    },
    spirits: {
      placeAt: (x, y, z) => seen.calls.push('spirits.placeAt ' + x + ' ' + y + ' ' + z),
      show: (options) => {
        seen.calls.push('spirits.show');
        seen.spirits.push(options);
      },
      hide: () => seen.calls.push('spirits.hide'),
      setPuzzle: (puzzle) => seen.spiritPuzzles.push(puzzle),
      reset: () => {
        seen.calls.push('spirits.reset');
        return true;
      },
      update: () => seen.calls.push('spirits.update'),
      writeTargets: () => seen.calls.push('spirits.writeTargets'),
    },
    scroll: {
      show: (prompt, rematch) => seen.scroll.push([prompt, rematch]),
      hide: () => {
        seen.scrollHides += 1;
      },
    },
    hud: { setQuestion: (prompt, rematch) => seen.hud.push([prompt, rematch]) },
    highContrast: () => highContrast,
  });
  return { presenter, seen };
}

function firstOfType<T extends Question['type']>(type: T, skip = 0): CurrentQuestion {
  const indices = pack.questions.flatMap((q, i) => (q.type === type ? [i] : []));
  const index = indices[skip];
  if (index === undefined) throw new Error('the showcase pack has a ' + type + ' question');
  return { question: pack.questions[index]!, questionIndex: index, comeback: false };
}

/** Types an answer text on the keypad, then Enter. Returns the response of the last key. */
function typeAnswer(presenter: QuestionPresenter, text: string): ReturnType<QuestionPresenter['onKey']> {
  for (const ch of text) expect(presenter.onKey(ch)).toBeNull();
  return presenter.onKey('Enter');
}

describe('QuestionPresenter', () => {
  it('maps every kit type to one mechanic', () => {
    expect(MECHANIC_FOR).toEqual({
      multipleChoice: 'wisps',
      numeric: 'runeAltar',
      order: 'candleRow',
      match: 'spiritChains',
    });
  });

  it('presents a multiple choice question: the prompt on the parchment and the HUD scroll, one wisp per option', () => {
    const { presenter, seen } = make(true);
    const current = firstOfType('multipleChoice');
    if (current.question.type !== 'multipleChoice') throw new Error('unreachable');
    presenter.begin(1234);
    presenter.present(current, ANCHOR);
    expect(seen.hud.at(-1)).toEqual([current.question.prompt, false]);
    expect(seen.scroll).toEqual([[current.question.prompt, false]]);
    expect(seen.wisps).toHaveLength(1);
    const shown = seen.wisps[0]!;
    expect(shown.options).toEqual(current.question.options);
    expect(shown.area).toBe(ANCHOR.wispArea);
    expect(shown.maxSpeed).toBe(ANCHOR.wispMaxSpeed);
    expect(shown.highContrast).toBe(true);
    expect(presenter.mechanic).toBe('wisps');
    expect(presenter.current).toBe(current);
  });

  it('shows the Rematch tag on a comeback from a real session (requirement 7.7)', () => {
    const host = new SessionHost();
    host.start(pack, 7, ZONES[0].types);
    const rightOf = (): number => {
      const q = host.state.current?.question;
      if (q?.type !== 'multipleChoice') throw new Error('expected multiple choice');
      return q.correctIndex;
    };
    host.answer((rightOf() + 1) % 2, ZONES[0].types);
    host.answer(rightOf(), ZONES[0].types);
    host.answer(rightOf(), ZONES[0].types);
    const current = host.state.current;
    expect(current?.comeback).toBe(true);
    const { presenter, seen } = make();
    presenter.present(current, ANCHOR);
    expect(seen.hud.at(-1)).toEqual([current!.question.prompt, true]);
    expect(seen.scroll.at(-1)).toEqual([current!.question.prompt, true]);
  });

  it('gives each presented question its own drift seed from the run seed, the same again for the same run', () => {
    const current = firstOfType('multipleChoice');
    const run = (seed: number): number[] => {
      const { presenter, seen } = make();
      presenter.begin(seed);
      presenter.present(current, ANCHOR);
      presenter.present(current, ANCHOR);
      return seen.wisps.map((w) => w.seed);
    };
    const a = run(99);
    expect(a[0]).not.toBe(a[1]);
    expect(run(99)).toEqual(a);
    expect(run(100)).not.toEqual(a);
  });

  it('hides the wisps before the next question and shows the altar for a numeric one at its anchor', () => {
    const { presenter, seen } = make();
    presenter.present(firstOfType('multipleChoice'), ANCHOR);
    const numeric = firstOfType('numeric');
    presenter.present(numeric, ANCHOR);
    expect(seen.wispHides).toBe(1);
    expect(seen.wisps).toHaveLength(1);
    expect(presenter.mechanic).toBe('runeAltar');
    expect(seen.altarPlaced.at(-1)).toEqual([1.2, 0, 4]);
    expect(seen.altarPortable.at(-1)).toBe(true);
    expect(seen.calls).toContain('altar.show');
    expect(seen.hud.at(-1)).toEqual([numeric.question.prompt, false]);
    expect(seen.scroll.at(-1)).toEqual([numeric.question.prompt, false]);
  });

  it('keeps the altar body hidden where it is part of the zone layout (the Crypt)', () => {
    const { presenter, seen } = make();
    presenter.present(firstOfType('numeric'), { ...ANCHOR, altarInLayout: true });
    expect(seen.altarPortable.at(-1)).toBe(false);
  });

  it('turns a wisp hit into the option index and ignores every other hit (requirement 7.1)', () => {
    const { presenter } = make();
    expect(presenter.onHit(TargetKind.Wisp, 0)).toBeNull();
    const current = firstOfType('multipleChoice');
    if (current.question.type !== 'multipleChoice') throw new Error('unreachable');
    presenter.present(current, ANCHOR);
    const n = current.question.options.length;
    for (let i = 0; i < n; i++) expect(presenter.onHit(TargetKind.Wisp, i)).toBe(i);
    expect(presenter.onHit(TargetKind.Wisp, n)).toBeNull();
    expect(presenter.onHit(TargetKind.Wisp, -1)).toBeNull();
    expect(presenter.onHit(TargetKind.Skeleton, 0)).toBeNull();
    expect(presenter.onHit(TargetKind.Candle, 0)).toBeNull();
  });

  it('clears the wisps, the parchment and the HUD prompt, and a null question clears too', () => {
    const { presenter, seen } = make();
    presenter.present(firstOfType('multipleChoice'), ANCHOR);
    presenter.clear();
    expect(seen.wispHides).toBe(1);
    expect(seen.scrollHides).toBe(1);
    expect(seen.hud.at(-1)).toEqual(['', false]);
    expect(presenter.current).toBeNull();
    expect(presenter.mechanic).toBeNull();
    presenter.present(firstOfType('multipleChoice'), ANCHOR);
    presenter.present(null, ANCHOR);
    expect(seen.wispHides).toBe(2);
    expect(seen.scrollHides).toBe(2);
    expect(presenter.onHit(TargetKind.Wisp, 0)).toBeNull();
  });
});

describe('QuestionPresenter rune altar (numeric)', () => {
  it('types on the slate and returns the text unchanged on Enter, then locks until the next question', () => {
    const { presenter, seen } = make();
    const current = firstOfType('numeric');
    presenter.present(current, ANCHOR);
    expect(presenter.typing).toBe(true);
    expect(typeAnswer(presenter, '3/4')).toBe('3/4');
    expect(seen.altarText.slice(0, 3)).toEqual(['3', '3/', '3/4']);
    expect(seen.altarPressed).toEqual(['3', '/', '4', 'Enter']);
    // A complete answer is waiting for the kit: more keys do nothing and the router stops typing.
    expect(presenter.typing).toBe(false);
    expect(presenter.onKey('5')).toBeNull();
    presenter.present(current, ANCHOR);
    expect(presenter.typing).toBe(true);
  });

  it('ignores Enter on an empty slate and keys that are not on the keypad', () => {
    const { presenter } = make();
    presenter.present(firstOfType('numeric'), ANCHOR);
    expect(presenter.onKey('Enter')).toBeNull();
    expect(presenter.onKey('a')).toBeNull();
    expect(presenter.onKey('Backspace')).toBeNull();
    expect(presenter.onKey('Enter')).toBeNull();
    expect(presenter.onKey(' ')).toBeNull();
    expect(presenter.onKey('Enter')).toBeNull();
  });

  it('does not type without an altar on screen, so a wisp question never sees keys', () => {
    const { presenter } = make();
    presenter.present(firstOfType('multipleChoice'), ANCHOR);
    expect(presenter.typing).toBe(false);
    expect(presenter.onKey('3')).toBeNull();
    expect(presenter.onKey('Enter')).toBeNull();
  });

  it('empties the slate and accepts typing again after a wrong answer (resetPuzzle)', () => {
    const { presenter, seen } = make();
    presenter.present(firstOfType('numeric'), ANCHOR);
    expect(typeAnswer(presenter, '9')).toBe('9');
    const clears = seen.calls.filter((c) => c === 'altar.clear').length;
    presenter.resetPuzzle();
    expect(seen.calls.filter((c) => c === 'altar.clear').length).toBe(clears + 1);
    expect(presenter.typing).toBe(true);
    expect(presenter.onKey('Enter')).toBeNull();
    expect(typeAnswer(presenter, '1/2')).toBe('1/2');
  });
});

describe('QuestionPresenter candle row (order)', () => {
  it('lights candles on hits and returns the whole order once every candle is lit', () => {
    const { presenter, seen } = make(true);
    const current = firstOfType('order');
    if (current.question.type !== 'order') throw new Error('unreachable');
    presenter.present(current, ANCHOR);
    expect(presenter.mechanic).toBe('candleRow');
    expect(seen.candles.at(-1)?.items).toEqual(current.question.items);
    expect(seen.candles.at(-1)?.highContrast).toBe(true);
    expect(seen.calls).toContain('candles.placeAt 0 0 5');
    const n = current.question.items.length;
    const order = Array.from({ length: n }, (_, i) => (i + 1) % n);
    for (const item of order.slice(0, -1)) expect(presenter.onHit(TargetKind.Candle, item)).toBeNull();
    expect(seen.candleLit.at(-1)).toEqual(order.slice(0, -1));
    expect(presenter.onHit(TargetKind.Candle, order[n - 1]!)).toEqual(order);
    // Locked until the next question: a shot in the burst changes nothing.
    expect(presenter.onHit(TargetKind.Candle, 0)).toBeNull();
  });

  it('ignores other kinds of target and an undo sends nothing', () => {
    const { presenter, seen } = make();
    presenter.present(firstOfType('order'), ANCHOR);
    expect(presenter.onHit(TargetKind.Wisp, 0)).toBeNull();
    expect(presenter.onHit(TargetKind.LeftSpirit, 0)).toBeNull();
    expect(presenter.onHit(TargetKind.Candle, 0)).toBeNull();
    expect(presenter.onHit(TargetKind.Candle, 0)).toBeNull();
    expect(seen.candleLit.at(-1)).toEqual([]);
  });

  it('puts every candle out after a wrong answer and accepts shots again', () => {
    const { presenter, seen } = make();
    const current = firstOfType('order');
    if (current.question.type !== 'order') throw new Error('unreachable');
    presenter.present(current, ANCHOR);
    const n = current.question.items.length;
    for (let i = 0; i < n; i++) presenter.onHit(TargetKind.Candle, i);
    presenter.resetPuzzle();
    expect(seen.calls).toContain('candles.reset');
    expect(seen.candleLit.at(-1)).toEqual([]);
    expect(presenter.onHit(TargetKind.Candle, 1)).toBeNull();
    expect(seen.candleLit.at(-1)).toEqual([1]);
  });
});

describe('QuestionPresenter spirit chains (match)', () => {
  it('shows the right spirits in a shuffled order that is a permutation', () => {
    const { presenter, seen } = make();
    const current = firstOfType('match');
    if (current.question.type !== 'match') throw new Error('unreachable');
    presenter.begin(5);
    presenter.present(current, ANCHOR);
    expect(presenter.mechanic).toBe('spiritChains');
    expect(seen.calls).toContain('spirits.placeAt -0.5 0 6');
    const shown = seen.spirits.at(-1)!;
    expect(shown.pairs).toEqual(current.question.pairs);
    const n = current.question.pairs.length;
    const rightOrder = [...(shown.rightOrder ?? [])];
    expect([...rightOrder].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    expect(rightOrder).not.toEqual(Array.from({ length: n }, (_, i) => i));
  });

  it('selects a left spirit, binds a right one, and returns the mapping when every left is bound', () => {
    const { presenter, seen } = make();
    const current = firstOfType('match');
    if (current.question.type !== 'match') throw new Error('unreachable');
    presenter.present(current, ANCHOR);
    const pairs = current.question.pairs;
    // A right spirit with nothing selected, and a left one alone, send nothing.
    expect(presenter.onHit(TargetKind.RightSpirit, 0)).toBeNull();
    for (let i = 0; i < pairs.length; i++) {
      expect(presenter.onHit(TargetKind.LeftSpirit, i)).toBeNull();
      expect(seen.spiritPuzzles.at(-1)?.selectedLeft).toBe(i);
      const response = presenter.onHit(TargetKind.RightSpirit, i);
      if (i < pairs.length - 1) expect(response).toBeNull();
      else expect(response).toEqual(Object.fromEntries(pairs.map((p) => [p.left, p.right])));
    }
    expect(presenter.onHit(TargetKind.LeftSpirit, 0)).toBeNull();
  });

  it('releases every chain after a wrong answer and accepts shots again', () => {
    const { presenter, seen } = make();
    const current = firstOfType('match');
    if (current.question.type !== 'match') throw new Error('unreachable');
    presenter.present(current, ANCHOR);
    const n = current.question.pairs.length;
    for (let i = 0; i < n; i++) {
      presenter.onHit(TargetKind.LeftSpirit, i);
      presenter.onHit(TargetKind.RightSpirit, (i + 1) % n);
    }
    presenter.resetPuzzle();
    expect(seen.calls).toContain('spirits.reset');
    expect(seen.spiritPuzzles.at(-1)).toEqual({ selectedLeft: null, boundRight: new Array(n).fill(null) });
    expect(presenter.onHit(TargetKind.LeftSpirit, 0)).toBeNull();
    expect(seen.spiritPuzzles.at(-1)?.selectedLeft).toBe(0);
  });
});

describe('QuestionPresenter shared behaviour', () => {
  it('hides the previous mechanic when the next question is presented, whatever the pair of types', () => {
    const types = ['multipleChoice', 'numeric', 'order', 'match'] as const;
    const hideCall = { numeric: 'altar.hide', order: 'candles.hide', match: 'spirits.hide' } as const;
    for (const from of types) {
      for (const to of types) {
        const { presenter, seen } = make();
        presenter.present(firstOfType(from), ANCHOR);
        const before = seen.calls.length;
        const hidesBefore = seen.wispHides;
        presenter.present(firstOfType(to), ANCHOR);
        if (from === 'multipleChoice') expect(seen.wispHides).toBe(hidesBefore + 1);
        else expect(seen.calls.slice(before)).toContain(hideCall[from]);
        expect(presenter.mechanic).toBe(MECHANIC_FOR[to]);
      }
    }
  });

  it('hides the mechanic and stops typing on clear, and a new run starts with nothing shown', () => {
    const { presenter, seen } = make();
    presenter.present(firstOfType('numeric'), ANCHOR);
    presenter.clear();
    expect(seen.calls).toContain('altar.hide');
    expect(presenter.typing).toBe(false);
    expect(presenter.onKey('1')).toBeNull();
    presenter.present(firstOfType('order'), ANCHOR);
    presenter.begin(3);
    expect(seen.calls).toContain('candles.hide');
    expect(presenter.mechanic).toBeNull();
    expect(presenter.onHit(TargetKind.Candle, 0)).toBeNull();
  });

  it('steps and writes targets for the shown puzzle only', () => {
    const { presenter, seen } = make();
    const set = createTargetSet();
    presenter.present(firstOfType('multipleChoice'), ANCHOR);
    presenter.update(0.016);
    presenter.writeTargets(set);
    expect(seen.calls).toEqual([]);
    presenter.present(firstOfType('order'), ANCHOR);
    presenter.update(0.016);
    presenter.writeTargets(set);
    expect(seen.calls.slice(-2)).toEqual(['candles.update', 'candles.writeTargets']);
    presenter.present(firstOfType('match'), ANCHOR);
    presenter.update(0.016);
    presenter.writeTargets(set);
    expect(seen.calls.slice(-2)).toEqual(['spirits.update', 'spirits.writeTargets']);
  });

  it('gives the burst point of a puzzle above its anchor, and none for wisps', () => {
    const { presenter } = make();
    const out = { x: 0, y: 0, z: 0 };
    presenter.present(firstOfType('multipleChoice'), ANCHOR);
    expect(presenter.answerPoint(out)).toBe(false);
    presenter.present(firstOfType('order'), ANCHOR);
    expect(presenter.answerPoint(out)).toBe(true);
    expect(out.x).toBe(0);
    expect(out.z).toBe(5);
    expect(out.y).toBeGreaterThan(0);
  });
});

describe('QuestionPresenter complete correct responses (property)', () => {
  /**
   * Drives the correct response of `current` through the presenter and returns what it hands to the game.
   * The correct answer is built from the question data only, in `order` choosing the hit sequence from `perm`.
   */
  function solve(current: CurrentQuestion, perm: readonly number[]): ReturnType<QuestionPresenter['onKey']> {
    const { presenter } = make();
    presenter.begin(11);
    presenter.present(current, ANCHOR);
    const q = current.question;
    switch (q.type) {
      case 'multipleChoice':
        return presenter.onHit(TargetKind.Wisp, q.correctIndex);
      case 'numeric': {
        return typeAnswer(presenter, String(q.answer));
      }
      case 'order': {
        let last: ReturnType<QuestionPresenter['onKey']> = null;
        for (const item of q.correctOrder) last = presenter.onHit(TargetKind.Candle, item);
        return last;
      }
      case 'match': {
        let last: ReturnType<QuestionPresenter['onKey']> = null;
        // Pair i goes with right spirit i (spirit j carries pairs[j].right), bound in any left order.
        const lefts = perm.filter((i) => i < q.pairs.length);
        for (const i of lefts) {
          presenter.onHit(TargetKind.LeftSpirit, i);
          last = presenter.onHit(TargetKind.RightSpirit, i);
        }
        return last;
      }
    }
  }

  it('is accepted by the kit for every question of the showcase pack, for any binding order', () => {
    // Validates: Requirements 9.4, 9.6, 9.8, 9.10
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: pack.questions.length - 1 }),
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6, 7], { minLength: 8, maxLength: 8 }),
        (index, perm) => {
          const question = pack.questions[index]!;
          const response = solve({ question, questionIndex: index, comeback: false }, perm);
          expect(response).not.toBeNull();
          expect(checkAnswer(question, response!).correct).toBe(true);
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('presentAnchorFor', () => {
  it('uses each zone wisp speed and clamps the zone index', () => {
    ZONES.forEach((zone, i) => expect(presentAnchorFor(i).wispMaxSpeed).toBe(zone.wispMaxSpeed));
    expect(presentAnchorFor(-3)).toBe(presentAnchorFor(0));
    expect(presentAnchorFor(99)).toBe(presentAnchorFor(ZONES.length - 1));
  });
});
