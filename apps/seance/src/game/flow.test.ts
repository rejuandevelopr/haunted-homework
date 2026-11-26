import {
  buildReport,
  bundledPackJson,
  playablePack,
  reportToText,
  validatePack,
  type Question,
  type QuestionPack,
} from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { SPIRIT_LINES } from '../spirit/lines';
import { advance, choose, select, start, submit, type FlowState } from './flow';

function loadPlayable(): { pack: QuestionPack; skipped: number } {
  const valid = validatePack(bundledPackJson('solar-system'));
  if (!valid.ok) throw new Error('bundled pack is invalid');
  const playable = playablePack(valid.pack);
  if (!playable.ok) throw new Error('no playable questions');
  return { pack: playable.pack, skipped: playable.skipped };
}

function begin(seed = 7): FlowState {
  const { pack, skipped } = loadPlayable();
  return start(pack, seed, skipped);
}

function current(state: FlowState): Question {
  if (state.session.current === null) throw new Error('no current question');
  return state.session.current.question;
}

function rightResponse(question: Question): number | string {
  if (question.type === 'multipleChoice') return question.correctIndex;
  if (question.type === 'numeric') return String(question.answer);
  throw new Error('not a playable question');
}

/** Answers right and goes on until the current question has the wanted type. */
function skipTo(state: FlowState, type: Question['type']): FlowState {
  let s = state;
  for (let guard = 0; guard < 20; guard += 1) {
    if (s.phase === 'asking' && current(s).type === type) return s;
    s = s.phase === 'asking' ? submit(s, rightResponse(current(s))) : advance(s);
  }
  throw new Error(`no ${type} question found`);
}

describe('start', () => {
  it('asks a playable question first and keeps the skipped count', () => {
    const s = begin();
    expect(s.phase).toBe('asking');
    expect(['multipleChoice', 'numeric']).toContain(current(s).type);
    expect(s.skipped).toBe(3);
    expect(s.answered).toBeNull();
    expect(SPIRIT_LINES.welcome).toContain(s.welcome);
  });
});

describe('select and choose', () => {
  it('moves the planchette with the arrow keys and wraps', () => {
    const s = skipTo(begin(), 'multipleChoice');
    const count = current(s).type === 'multipleChoice' ? (current(s) as { options: string[] }).options.length : 0;
    expect(select(s, 'ArrowRight').selected).toBe(1);
    expect(select(s, 'ArrowLeft').selected).toBe(count - 1);
    expect(select(s, 'Enter')).toBe(s);
  });

  it('glides first (moving), then submit sends the answer', () => {
    const s = skipTo(begin(), 'multipleChoice');
    const q = current(s);
    if (q.type !== 'multipleChoice') throw new Error('expected multiple choice');
    expect(choose(s, 99)).toBe(s);
    const moving = choose(s, q.correctIndex);
    expect(moving.phase).toBe('moving');
    expect(moving.selected).toBe(q.correctIndex);
    expect(submit(moving, q.correctIndex).phase).toBe('right');
  });
});

describe('a right answer', () => {
  it('lights the candles, scores, shows a kit line and moves on', () => {
    const s = skipTo(begin(), 'multipleChoice');
    const q = current(s);
    const after = submit(s, rightResponse(q));
    expect(after.phase).toBe('right');
    expect(after.answered?.correct).toBe(true);
    expect(SPIRIT_LINES.right).toContain(after.answered?.line);
    expect(after.session.score).toBeGreaterThan(s.session.score);
    const onward = advance(after);
    expect(onward.phase).toBe('asking');
    expect(current(onward).id).not.toBe(q.id);
  });
});

describe('a wrong answer', () => {
  it('shows the hint, then the card with the explanation and the reason, then the next question', () => {
    const s = skipTo(begin(), 'multipleChoice');
    const q = current(s);
    if (q.type !== 'multipleChoice') throw new Error('expected multiple choice');
    const wrong = q.options.findIndex((_, i) => i !== q.correctIndex);
    const hint = submit(s, wrong);
    expect(hint.phase).toBe('hint');
    expect(hint.answered?.correct).toBe(false);
    expect(SPIRIT_LINES.wrong).toContain(hint.answered?.line);
    expect(hint.session.streak).toBe(0);
    expect(hint.session.log).toHaveLength(s.session.log.length + 1);

    const card = advance(hint);
    expect(card.phase).toBe('card');
    expect(card.answered?.explanation).toBe(q.explanation);
    expect(card.answered?.reason).toBe(q.distractorReasons[String(wrong)] ?? null);
    expect(card.answered?.correctText).toBe(q.options[q.correctIndex]);

    expect(advance(card).phase).toBe('asking');
  });

  it('brings the question back later with a comeback line', () => {
    let s = skipTo(begin(), 'multipleChoice');
    const q = current(s);
    if (q.type !== 'multipleChoice') throw new Error('expected multiple choice');
    s = advance(advance(submit(s, q.options.findIndex((_, i) => i !== q.correctIndex))));
    let seen = false;
    for (let guard = 0; guard < 20 && s.phase !== 'done'; guard += 1) {
      if (s.phase === 'asking' && s.session.current?.comeback) {
        seen = true;
        expect(SPIRIT_LINES.comeback).toContain(s.lead);
        break;
      }
      s = s.phase === 'asking' ? submit(s, rightResponse(current(s))) : advance(s);
    }
    expect(seen).toBe(true);
  });
});

describe('a numeric question', () => {
  it('accepts the typed answer, marks nonsense wrong and ignores a blank answer', () => {
    const s = skipTo(begin(), 'numeric');
    expect(submit(s, '   ')).toBe(s);
    expect(submit(s, 'banana').phase).toBe('hint');
    expect(submit(s, rightResponse(current(s))).phase).toBe('right');
  });
});

describe('the end', () => {
  it('finishes after at most 12 answers and gives a text report', () => {
    let s = begin();
    for (let guard = 0; guard < 60 && s.phase !== 'done'; guard += 1) {
      s = s.phase === 'asking' ? submit(s, rightResponse(current(s))) : advance(s);
    }
    expect(s.phase).toBe('done');
    expect(s.session.status).toBe('finished');
    expect(SPIRIT_LINES.finish).toContain(s.closing);
    expect(s.session.answered).toBeLessThanOrEqual(12);
    const text = reportToText(buildReport(s.session));
    expect(text.length).toBeGreaterThan(0);
  });
});
