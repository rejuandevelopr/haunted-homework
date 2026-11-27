import { bundledPackJson, playablePack, validatePack } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { advance, choose, start, submit, type FlowState } from '../game/flow';
import { ghostVisible, puffVisible } from './sceneModel';

/** A séance that is asking a multiple choice question (earlier questions are answered on the way). */
function atChoice(): FlowState {
  const valid = validatePack(bundledPackJson('solar-system'));
  if (!valid.ok) throw new Error('bundled pack is invalid');
  const playable = playablePack(valid.pack);
  if (!playable.ok) throw new Error('no playable questions');
  let s = start(playable.pack, 5, playable.skipped);
  for (let guard = 0; guard < 20; guard += 1) {
    const q = s.session.current?.question;
    if (s.phase === 'asking' && q?.type === 'multipleChoice') return s;
    s = s.phase === 'asking' && q ? submit(s, q.type === 'numeric' ? String(q.answer) : 0) : advance(s);
  }
  throw new Error('no multiple choice question');
}

describe('the ghost', () => {
  it('is never there before the player chooses', () => {
    const s = atChoice();
    expect(s.phase).toBe('asking');
    expect(ghostVisible(s)).toBe(false);
    const q = s.session.current?.question;
    if (q?.type !== 'multipleChoice') throw new Error('expected multiple choice');
    const moving = choose(s, q.correctIndex);
    expect(moving.phase).toBe('moving'); // the beam is on the answer, the answer is not sent yet
    expect(ghostVisible(moving)).toBe(false);
  });

  it('appears after a right answer and nowhere else', () => {
    const s = atChoice();
    const q = s.session.current?.question;
    if (q?.type !== 'multipleChoice') throw new Error('expected multiple choice');

    const right = submit(s, q.correctIndex);
    expect(right.phase).toBe('right');
    expect(ghostVisible(right)).toBe(true);
    expect(puffVisible(right)).toBe(false);
    expect(ghostVisible(advance(right))).toBe(false);

    const wrong = submit(s, q.options.findIndex((_, i) => i !== q.correctIndex));
    expect(wrong.phase).toBe('hint');
    expect(ghostVisible(wrong)).toBe(false);
    expect(puffVisible(wrong)).toBe(true);
    const card = advance(wrong);
    expect(ghostVisible(card)).toBe(false);
    expect(puffVisible(card)).toBe(false);
  });
});
