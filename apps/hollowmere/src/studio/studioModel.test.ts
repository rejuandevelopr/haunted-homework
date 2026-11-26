import { GENERATE_LIMITS, validatePack, type QuestionPack } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcase from '@hlk/kit/content/showcase-fractions.json';
import { failureFor } from './failures';
import {
  COUNT_CHOICES,
  DEFAULT_FORM,
  INITIAL_STATE,
  checkForm,
  deleteBlockedReason,
  notesCounter,
  reduce,
  type FormValues,
  type StudioState,
} from './studioModel';

const checked = validatePack(showcase);
if (!checked.ok) throw new Error('showcase must be valid');
const fullPack: QuestionPack = checked.pack;

/** A valid pack with the first `count` questions. */
function packWith(count: number, edit?: (questions: QuestionPack['questions']) => QuestionPack['questions']): QuestionPack {
  const questions = edit ? edit(fullPack.questions.slice(0, count)) : fullPack.questions.slice(0, count);
  const result = validatePack({ ...fullPack, questions });
  if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
  return result.pack;
}

const valid: FormValues = {
  topic: 'The water cycle',
  gradeBand: '3-4',
  count: '12',
  sourceTitle: 'OpenStax Science',
  sourceUrl: 'https://openstax.org/details/books/science',
  notes: '',
};

const previewState = (pack: QuestionPack): StudioState => ({ name: 'preview', values: valid, pack, repaired: false, notice: null });

describe('checkForm', () => {
  it('asks for a topic and a source on a fresh form, in plain words', () => {
    const result = checkForm(DEFAULT_FORM);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems.join(' ')).toContain('Topic is required.');
    expect(result.problems.join(' ')).toContain('Source title is required.');
    expect(result.problems.join(' ')).toContain('Source link');
    for (const problem of result.problems) expect(problem).not.toMatch(/^[\w.]+:/);
  });

  it('accepts a complete form and turns it into a request', () => {
    const result = checkForm(valid);
    expect(result).toMatchObject({ ok: true, input: { topic: 'The water cycle', gradeBand: '3-4', count: 12, source: { title: 'OpenStax Science' } } });
  });

  it('checks the number of questions: 8 to 15, whole, and not empty', () => {
    for (const [count, ok] of [['8', true], ['15', true], ['7', false], ['16', false], ['12.5', false], ['', false], ['abc', false]] as const) {
      expect(checkForm({ ...valid, count }).ok, count).toBe(ok);
    }
    expect(COUNT_CHOICES).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
  });

  it('refuses a source link that is not https, and notes over 4,000 characters', () => {
    expect(checkForm({ ...valid, sourceUrl: 'http://example.org/x' }).ok).toBe(false);
    expect(checkForm({ ...valid, sourceUrl: 'javascript:alert(1)' }).ok).toBe(false);
    expect(checkForm({ ...valid, notes: 'a'.repeat(GENERATE_LIMITS.notesMax) }).ok).toBe(true);
    expect(checkForm({ ...valid, notes: 'a'.repeat(GENERATE_LIMITS.notesMax + 1) }).ok).toBe(false);
  });
});

describe('notesCounter', () => {
  it('shows the length and flags a note that is too long', () => {
    expect(notesCounter('hello')).toEqual({ text: '5 / 4,000', tooLong: false });
    expect(notesCounter('a'.repeat(4001))).toEqual({ text: '4,001 / 4,000 (too long)', tooLong: true });
  });
});

describe('reduce: form, generating, error', () => {
  it('starts on an empty form', () => {
    expect(INITIAL_STATE).toEqual({ name: 'form', values: DEFAULT_FORM });
  });

  it('a valid submit starts generating with the checked request', () => {
    const next = reduce(INITIAL_STATE, { type: 'submit', values: valid });
    expect(next).toMatchObject({ name: 'generating', values: valid, input: { count: 12 } });
  });

  it('an invalid submit stays on the form and keeps what was typed', () => {
    const typed = { ...DEFAULT_FORM, topic: 'Rivers' };
    expect(reduce(INITIAL_STATE, { type: 'submit', values: typed })).toEqual({ name: 'form', values: typed });
  });

  it('ignores a second submit while generating (a double click)', () => {
    const generating = reduce(INITIAL_STATE, { type: 'submit', values: valid });
    expect(reduce(generating, { type: 'submit', values: valid })).toBe(generating);
  });

  it('shows the lesson when it arrives, and drops an answer that arrives when no lesson is being made', () => {
    const generating = reduce(INITIAL_STATE, { type: 'submit', values: valid });
    const preview = reduce(generating, { type: 'generated', pack: fullPack, repaired: true });
    expect(preview).toMatchObject({ name: 'preview', repaired: true, notice: null });
    expect(reduce(INITIAL_STATE, { type: 'generated', pack: fullPack, repaired: false })).toBe(INITIAL_STATE);
    expect(reduce(preview, { type: 'generated', pack: fullPack, repaired: false })).toBe(preview);
  });

  it('a failure keeps the form values, and "Try again" asks again with them', () => {
    const generating = reduce(INITIAL_STATE, { type: 'submit', values: valid });
    const failure = failureFor('upstream_unavailable');
    const error = reduce(generating, { type: 'failed', failure });
    expect(error).toMatchObject({ name: 'error', values: valid, failure });
    const again = reduce(error, { type: 'retry' });
    expect(again).toMatchObject({ name: 'generating', values: valid });
    expect(reduce(again, { type: 'retry' })).toBe(again);
  });

  it('"Change the form" goes back with the values, from an error and from the preview', () => {
    const error = reduce(reduce(INITIAL_STATE, { type: 'submit', values: valid }), { type: 'failed', failure: failureFor('network') });
    expect(reduce(error, { type: 'backToForm' })).toEqual({ name: 'form', values: valid });
    expect(reduce(previewState(fullPack), { type: 'backToForm' })).toEqual({ name: 'form', values: valid });
    const generating = reduce(INITIAL_STATE, { type: 'submit', values: valid });
    expect(reduce(generating, { type: 'backToForm' })).toBe(generating);
  });
});

describe('saving and sharing', () => {
  const preview = (): StudioState => previewState(fullPack);

  it('Save moves a valid lesson to saving, and a second click while saving does nothing', () => {
    const saving = reduce(preview(), { type: 'save' });
    expect(saving).toMatchObject({ name: 'saving', values: valid, repaired: false });
    if (saving.name !== 'saving') throw new Error('expected saving');
    expect(saving.pack).toBe(fullPack);
    expect(reduce(saving, { type: 'save' })).toBe(saving);
  });

  it('refuses to save a lesson that fails the kit validator, and says so', () => {
    const broken = { ...fullPack, questions: fullPack.questions.slice(0, 3) } as QuestionPack;
    const state = reduce(previewState(broken), { type: 'save' });
    expect(state).toMatchObject({ name: 'preview' });
    if (state.name !== 'preview') throw new Error('expected preview');
    expect(state.notice).toContain('cannot be saved');
  });

  it('a saved lesson goes to the share screen with its id, and only from saving', () => {
    const saving = reduce(preview(), { type: 'save' });
    const shared = reduce(saving, { type: 'saved', id: 'AbCdEfGhIj' });
    expect(shared).toMatchObject({ name: 'shared', id: 'AbCdEfGhIj', values: valid });
    expect(reduce(preview(), { type: 'saved', id: 'AbCdEfGhIj' }).name).toBe('preview');
    expect(reduce(INITIAL_STATE, { type: 'saved', id: 'AbCdEfGhIj' })).toBe(INITIAL_STATE);
  });

  it('a failed save returns to the review with the same lesson and the reason, ready to try again', () => {
    const saving = reduce(preview(), { type: 'save' });
    const failure = failureFor('upstream_unavailable', { action: 'save' });
    const back = reduce(saving, { type: 'saveFailed', failure });
    if (back.name !== 'preview') throw new Error('expected preview');
    expect(back.pack).toBe(fullPack);
    expect(back.notice).toBe(failure.message);
    expect(reduce(back, { type: 'save' }).name).toBe('saving');
    expect(reduce(preview(), { type: 'saveFailed', failure }).name).toBe('preview');
  });

  it('does not let the teacher leave or change the lesson while it is saving or after it is saved', () => {
    const saving = reduce(preview(), { type: 'save' });
    expect(reduce(saving, { type: 'backToForm' })).toBe(saving);
    expect(reduce(saving, { type: 'deleteQuestion', id: 'fr-01' })).toBe(saving);
    const shared = reduce(saving, { type: 'saved', id: 'AbCdEfGhIj' });
    expect(reduce(shared, { type: 'backToForm' })).toBe(shared);
    expect(reduce(shared, { type: 'deleteQuestion', id: 'fr-01' })).toBe(shared);
    expect(reduce(shared, { type: 'save' })).toBe(shared);
  });

  it('"Make another lesson" starts with an empty form, only from the share screen', () => {
    const shared = reduce(reduce(preview(), { type: 'save' }), { type: 'saved', id: 'AbCdEfGhIj' });
    expect(reduce(shared, { type: 'startOver' })).toEqual({ name: 'form', values: DEFAULT_FORM });
    expect(reduce(preview(), { type: 'startOver' }).name).toBe('preview');
  });
});

describe('deleting questions', () => {
  it('deletes a question and keeps a valid lesson', () => {
    const next = reduce(previewState(fullPack), { type: 'deleteQuestion', id: 'fr-03' });
    if (next.name !== 'preview') throw new Error('expected preview');
    expect(next.pack.questions).toHaveLength(fullPack.questions.length - 1);
    expect(next.pack.questions.some((q) => q.id === 'fr-03')).toBe(false);
    expect(validatePack(next.pack).ok).toBe(true);
    expect(next.notice).toBeNull();
  });

  it('does not change the lesson it was given', () => {
    const before = fullPack.questions.length;
    reduce(previewState(fullPack), { type: 'deleteQuestion', id: 'fr-03' });
    expect(fullPack.questions).toHaveLength(before);
  });

  it('refuses to go under 8 questions, with a reason that is announced', () => {
    const eight = packWith(8);
    const state = reduce(previewState(eight), { type: 'deleteQuestion', id: 'fr-01' });
    if (state.name !== 'preview') throw new Error('expected preview');
    expect(state.pack.questions).toHaveLength(8);
    expect(state.notice).toContain('at least 8 questions');
    expect(deleteBlockedReason(eight, 'fr-01')).toContain('at least 8 questions');
  });

  it('refuses to leave the lesson with one difficulty level', () => {
    const pack = packWith(9, (questions) => questions.map((q, i) => ({ ...q, difficulty: i === 4 ? 2 : 1 })));
    const only = pack.questions[4]?.id ?? '';
    expect(deleteBlockedReason(pack, only)).toContain('easier and harder');
    expect(deleteBlockedReason(pack, pack.questions[0]?.id ?? '')).toBeNull();
    const state = reduce(previewState(pack), { type: 'deleteQuestion', id: only });
    if (state.name !== 'preview') throw new Error('expected preview');
    expect(state.pack.questions).toHaveLength(9);
    expect(state.notice).toContain('easier and harder');
  });

  it('can delete one question at a time down to 8, and then stops', () => {
    let state: StudioState = previewState(fullPack);
    for (const question of fullPack.questions.slice(8).reverse()) {
      state = reduce(state, { type: 'deleteQuestion', id: question.id });
    }
    if (state.name !== 'preview') throw new Error('expected preview');
    expect(state.pack.questions).toHaveLength(8);
    expect(validatePack(state.pack).ok).toBe(true);
    const stuck = reduce(state, { type: 'deleteQuestion', id: 'fr-01' });
    if (stuck.name !== 'preview') throw new Error('expected preview');
    expect(stuck.pack.questions).toHaveLength(8);
  });

  it('ignores a delete when no lesson is on screen', () => {
    expect(reduce(INITIAL_STATE, { type: 'deleteQuestion', id: 'fr-01' })).toBe(INITIAL_STATE);
  });
});
