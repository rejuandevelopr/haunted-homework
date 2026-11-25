// Pure: the Lesson Studio's form rules and its state machine (form, generating, error, preview).
// No DOM and no network here, so every rule can be tested. The views and `api.ts` do the rest.
import {
  GENERATE_LIMITS,
  GRADE_BANDS,
  parseGenerateInput,
  validatePack,
  type GenerateInput,
  type GradeBand,
  type QuestionPack,
} from '@hlk/kit';
import type { StudioFailure } from './failures';

/** The form as the teacher typed it. Everything is text, so a half typed form can be kept. */
export interface FormValues {
  readonly topic: string;
  readonly gradeBand: GradeBand;
  /** A whole number as text, 8 to 15. */
  readonly count: string;
  readonly sourceTitle: string;
  readonly sourceUrl: string;
  readonly notes: string;
}

/** A fresh form. */
export const DEFAULT_FORM: FormValues = {
  topic: '',
  gradeBand: GRADE_BANDS[1],
  count: '12',
  sourceTitle: '',
  sourceUrl: '',
  notes: '',
};

/** The numbers a teacher can pick for "number of questions". */
export const COUNT_CHOICES: readonly number[] = Array.from(
  { length: GENERATE_LIMITS.countMax - GENERATE_LIMITS.countMin + 1 },
  (_, i) => GENERATE_LIMITS.countMin + i,
);

/** Result of checking the form: the request, or what is still missing in words a teacher can read. */
export type FormCheck = { readonly ok: true; readonly input: GenerateInput } | { readonly ok: false; readonly problems: string[] };

/**
 * Checks the form with the same rules the API uses (`parseGenerateInput`).
 *
 * @param values What is in the form now.
 */
export function checkForm(values: FormValues): FormCheck {
  const result = parseGenerateInput({
    topic: values.topic,
    gradeBand: values.gradeBand,
    count: values.count.trim() === '' ? Number.NaN : Number(values.count),
    notes: values.notes,
    source: { title: values.sourceTitle, url: values.sourceUrl },
  });
  if (result.ok) return { ok: true, input: result.input };
  // Drop the "source.url: " prefix: the messages already name the field.
  return { ok: false, problems: result.errors.map((error) => error.replace(/^[\w.]+:\s*/, '')) };
}

/** Text for the counter under the notes box, for example "123 / 4,000". */
export function notesCounter(notes: string): { readonly text: string; readonly tooLong: boolean } {
  const max = GENERATE_LIMITS.notesMax;
  const tooLong = notes.length > max;
  const text = `${notes.length.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}`;
  return { text: tooLong ? `${text} (too long)` : text, tooLong };
}

/**
 * Why a question cannot be deleted, or null when it can. A lesson keeps at least 8 questions and at least
 * two difficulty levels, because `validatePack` rejects anything less and Save needs a valid lesson.
 *
 * @param pack The lesson on screen.
 * @param questionId The question the teacher wants to delete.
 */
export function deleteBlockedReason(pack: QuestionPack, questionId: string): string | null {
  if (pack.questions.length <= GENERATE_LIMITS.countMin) {
    return `A lesson needs at least ${GENERATE_LIMITS.countMin} questions, so this one has to stay.`;
  }
  const without = { ...pack, questions: pack.questions.filter((question) => question.id !== questionId) };
  const result = validatePack(without);
  if (result.ok) return null;
  if (result.errors.some((error) => error.code === 'too-few-difficulty-levels')) {
    return 'A lesson needs easier and harder questions, so this one has to stay.';
  }
  return 'This question cannot be deleted without breaking the lesson.';
}

export type StudioState =
  | { readonly name: 'form'; readonly values: FormValues }
  | { readonly name: 'saving'; readonly values: FormValues; readonly pack: QuestionPack; readonly repaired: boolean }
  | { readonly name: 'shared'; readonly values: FormValues; readonly pack: QuestionPack; readonly id: string }
  | { readonly name: 'generating'; readonly values: FormValues; readonly input: GenerateInput }
  | { readonly name: 'error'; readonly values: FormValues; readonly input: GenerateInput | null; readonly failure: StudioFailure }
  | {
      readonly name: 'preview';
      readonly values: FormValues;
      readonly pack: QuestionPack;
      readonly repaired: boolean;
      /** A line to announce after an action that was refused, for example a blocked delete. */
      readonly notice: string | null;
    };

export type StudioEvent =
  | { readonly type: 'submit'; readonly values: FormValues }
  | { readonly type: 'generated'; readonly pack: QuestionPack; readonly repaired: boolean }
  | { readonly type: 'failed'; readonly failure: StudioFailure }
  | { readonly type: 'retry' }
  | { readonly type: 'backToForm' }
  | { readonly type: 'deleteQuestion'; readonly id: string }
  | { readonly type: 'save' }
  | { readonly type: 'saved'; readonly id: string }
  | { readonly type: 'saveFailed'; readonly failure: StudioFailure }
  | { readonly type: 'startOver' };

/** The text shown on the Save button. */
export const SAVE_LABEL = 'Save and share';

/** The state a page starts in. */
export const INITIAL_STATE: StudioState = { name: 'form', values: DEFAULT_FORM };

/**
 * The state machine. An event that does not apply in the current state returns the same state object, so a
 * double click or a late answer changes nothing.
 *
 * @param state Where the Studio is.
 * @param event What just happened.
 */
export function reduce(state: StudioState, event: StudioEvent): StudioState {
  switch (event.type) {
    case 'submit': {
      if (state.name !== 'form') return state;
      const check = checkForm(event.values);
      // An invalid form keeps the typed values and stays on the form (the button is disabled, so this is a guard).
      if (!check.ok) return { name: 'form', values: event.values };
      return { name: 'generating', values: event.values, input: check.input };
    }
    case 'generated':
      if (state.name !== 'generating') return state;
      return { name: 'preview', values: state.values, pack: event.pack, repaired: event.repaired, notice: null };
    case 'failed':
      if (state.name !== 'generating') return state;
      return { name: 'error', values: state.values, input: state.input, failure: event.failure };
    case 'retry': {
      // "Try again" keeps every form value and asks again.
      if (state.name !== 'error') return state;
      const check = checkForm(state.values);
      return check.ok ? { name: 'generating', values: state.values, input: check.input } : { name: 'form', values: state.values };
    }
    case 'backToForm':
      // Only from the review or an error. Not while a lesson is being written or saved, and not after saving.
      if (state.name !== 'preview' && state.name !== 'error') return state;
      return { name: 'form', values: state.values };
    case 'deleteQuestion': {
      if (state.name !== 'preview') return state;
      const reason = deleteBlockedReason(state.pack, event.id);
      if (reason !== null) return { ...state, notice: reason };
      const result = validatePack({ ...state.pack, questions: state.pack.questions.filter((question) => question.id !== event.id) });
      // `deleteBlockedReason` already checked, so this holds. If it ever does not, nothing is deleted.
      return result.ok ? { ...state, pack: result.pack, notice: null } : { ...state, notice: 'This question cannot be deleted.' };
    }
    case 'save': {
      // Save needs a lesson that passes the kit validator. A second click while saving does nothing.
      if (state.name !== 'preview') return state;
      if (!validatePack(state.pack).ok) return { ...state, notice: 'This lesson does not pass the fairness check, so it cannot be saved.' };
      return { name: 'saving', values: state.values, pack: state.pack, repaired: state.repaired };
    }
    case 'saved':
      if (state.name !== 'saving') return state;
      return { name: 'shared', values: state.values, pack: state.pack, id: event.id };
    case 'saveFailed':
      // Back to the review with the same lesson. The Save button is still there to try again.
      if (state.name !== 'saving') return state;
      return { name: 'preview', values: state.values, pack: state.pack, repaired: state.repaired, notice: event.failure.message };
    case 'startOver':
      if (state.name !== 'shared') return state;
      return INITIAL_STATE;
  }
}
