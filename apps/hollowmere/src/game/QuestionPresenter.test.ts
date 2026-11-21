import { validatePack, type CurrentQuestion, type Question, type QuestionPack } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcaseJson from '../content/showcase-fractions.json';
import type { WispsShowOptions } from '../entities/Wisps';
import { TargetKind } from '../rules/hitscan';
import { ZONES } from '../rules/zones';
import { MECHANIC_FOR, QuestionPresenter, type PresentAnchor } from './QuestionPresenter';
import { SessionHost } from './SessionHost';
import { presentAnchorFor } from './zoneAnchors';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const pack: QuestionPack = validated.pack;

const ANCHOR: PresentAnchor = { wispArea: { x: 0, z: 11, halfWidth: 3.9, halfDepth: 0.5, y: 1.4 }, wispMaxSpeed: 0.5 };

interface Seen {
  wisps: WispsShowOptions[];
  wispHides: number;
  scroll: [string, boolean][];
  scrollHides: number;
  hud: [string, boolean][];
}

function make(highContrast = false): { presenter: QuestionPresenter; seen: Seen } {
  const seen: Seen = { wisps: [], wispHides: 0, scroll: [], scrollHides: 0, hud: [] };
  const presenter = new QuestionPresenter({
    wisps: {
      show: (options) => seen.wisps.push(options),
      hide: () => {
        seen.wispHides += 1;
      },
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

function firstOfType<T extends Question['type']>(type: T): CurrentQuestion {
  const index = pack.questions.findIndex((q) => q.type === type);
  if (index < 0) throw new Error('the showcase pack has a ' + type + ' question');
  return { question: pack.questions[index]!, questionIndex: index, comeback: false };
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

  it('hides the wisps before the next question and shows the prompt alone for types without a view yet', () => {
    const { presenter, seen } = make();
    presenter.present(firstOfType('multipleChoice'), ANCHOR);
    const numeric = firstOfType('numeric');
    presenter.present(numeric, ANCHOR);
    expect(seen.wispHides).toBe(1);
    expect(seen.wisps).toHaveLength(1);
    expect(presenter.mechanic).toBe('runeAltar');
    expect(seen.hud.at(-1)).toEqual([numeric.question.prompt, false]);
    expect(seen.scroll.at(-1)).toEqual([numeric.question.prompt, false]);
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

describe('presentAnchorFor', () => {
  it('uses each zone wisp speed and clamps the zone index', () => {
    ZONES.forEach((zone, i) => expect(presentAnchorFor(i).wispMaxSpeed).toBe(zone.wispMaxSpeed));
    expect(presentAnchorFor(-3)).toBe(presentAnchorFor(0));
    expect(presentAnchorFor(99)).toBe(presentAnchorFor(ZONES.length - 1));
  });
});
