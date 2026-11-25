import { GRADE_BANDS, type GradeBand } from '@hlk/kit';
import { el, uid, type View } from './dom';
import { checkForm, COUNT_CHOICES, notesCounter, type FormValues } from './studioModel';

export interface FormOptions {
  readonly values: FormValues;
  readonly onSubmit: (values: FormValues) => void;
}

export interface FormView extends View {
  /** Puts the keyboard focus on the first field. */
  focus(): void;
}

/** The label of the button that makes the lesson. */
export const SUMMON_LABEL = 'Summon the questions';

function field(labelText: string, control: HTMLElement, size: 'full' | 'half' | 'wide' | 'narrow', extra?: HTMLElement): HTMLDivElement {
  const wrapper = el('div', `st-field st-field-${size}`);
  const label = el('label', 'st-label', labelText);
  label.htmlFor = control.id;
  wrapper.append(label, control);
  if (extra) wrapper.append(extra);
  return wrapper;
}

function textInput(id: string, value: string, placeholder: string, type: 'text' | 'url' = 'text'): HTMLInputElement {
  const input = el('input', 'st-input');
  input.id = id;
  input.type = type;
  input.value = value;
  input.placeholder = placeholder;
  input.autocomplete = 'off';
  input.spellcheck = type === 'text';
  return input;
}

/**
 * The create screen: topic, grade, number of questions, the source, optional notes and the "Summon the
 * questions" button. The button stays inactive (and says why) until the form passes the same checks the
 * API makes. It uses `aria-disabled`, not `disabled`, so the reason can be reached with the keyboard.
 */
export function showForm(parent: HTMLElement, options: FormOptions): FormView {
  let values: FormValues = options.values;
  const titleId = uid('st-form-title');

  const panel = el('section', 'st-panel');
  panel.setAttribute('aria-labelledby', titleId);
  const title = el('h2', 'st-panel-title', 'Lesson Summoner');
  title.id = titleId;

  const form = el('form', 'st-form');
  form.noValidate = true;

  const topic = textInput(uid('st-topic'), values.topic, 'e.g. The water cycle');
  topic.required = true;
  topic.setAttribute('aria-required', 'true');

  const grade = el('select', 'st-input');
  grade.id = uid('st-grade');
  for (const band of GRADE_BANDS) {
    const option = el('option', undefined, `Grades ${band}`);
    option.value = band;
    option.selected = band === values.gradeBand;
    grade.append(option);
  }

  const count = el('select', 'st-input');
  count.id = uid('st-count');
  for (const choice of COUNT_CHOICES) {
    const option = el('option', undefined, String(choice));
    option.value = String(choice);
    option.selected = String(choice) === values.count;
    count.append(option);
  }

  const sourceTitle = textInput(uid('st-source-title'), values.sourceTitle, 'e.g. OpenStax Science, chapter 2');
  sourceTitle.required = true;
  sourceTitle.setAttribute('aria-required', 'true');
  const sourceUrl = textInput(uid('st-source-url'), values.sourceUrl, 'https://', 'url');
  sourceUrl.required = true;
  sourceUrl.setAttribute('aria-required', 'true');

  const notes = el('textarea', 'st-input st-notes');
  notes.id = uid('st-notes');
  notes.rows = 6;
  notes.value = values.notes;
  notes.placeholder = 'Paste your classroom notes, texts or study materials here to help the spirits write the questions.';
  const counter = el('p', 'st-counter');
  counter.id = uid('st-counter');
  notes.setAttribute('aria-describedby', counter.id);

  const hint = el('p', 'st-hint');
  hint.id = uid('st-hint');
  hint.setAttribute('aria-live', 'polite');

  const button = el('button', 'st-btn st-btn-primary st-btn-big', SUMMON_LABEL);
  button.type = 'submit';
  button.setAttribute('aria-describedby', hint.id);

  const sourceNote = el('p', 'st-note', 'Every lesson needs a source: the book or page the facts come from. Teachers will see it at the bottom of the lesson.');

  // The CSS grid puts topic, grade and count on one row, and the two source fields on the next.
  form.append(
    field('Topic', topic, 'wide'),
    field('Grade', grade, 'narrow'),
    field('Number of questions', count, 'narrow'),
    field('Source title', sourceTitle, 'half'),
    field('Source link', sourceUrl, 'half'),
    sourceNote,
    field('Lesson notes (optional)', notes, 'full', counter),
    button,
    hint,
  );
  panel.append(title, form);

  const refresh = (): void => {
    const check = checkForm(values);
    const noteState = notesCounter(values.notes);
    counter.textContent = noteState.text;
    counter.classList.toggle('st-counter-bad', noteState.tooLong);
    button.setAttribute('aria-disabled', check.ok ? 'false' : 'true');
    hint.textContent = check.ok ? 'Ready. Making a lesson takes about 10 to 30 seconds.' : `Still needed: ${check.problems.join(' ')}`;
    hint.classList.toggle('st-hint-ready', check.ok);
  };

  const read = (): void => {
    values = {
      topic: topic.value,
      gradeBand: (GRADE_BANDS.find((band) => band === grade.value) ?? values.gradeBand) as GradeBand,
      count: count.value,
      sourceTitle: sourceTitle.value,
      sourceUrl: sourceUrl.value,
      notes: notes.value,
    };
    refresh();
  };
  for (const control of [topic, grade, count, sourceTitle, sourceUrl, notes]) {
    control.addEventListener('input', read);
    control.addEventListener('change', read);
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    // An inactive button must do nothing, but the reason is already in the hint.
    if (checkForm(values).ok) options.onSubmit(values);
    else hint.focus();
  });
  hint.tabIndex = -1;

  refresh();
  parent.append(panel);
  return {
    root: panel,
    focus: () => topic.focus(),
    dispose: () => panel.remove(),
  };
}
