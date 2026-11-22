import { checkAnswer } from '@hlk/kit';
import type { Question } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { NUMERIC_MAX_LENGTH, createNumericEntry, numericResponse, typeKey } from './numericEntry';
import type { NumericEntry } from './numericEntry';

const ALLOWED = '0123456789/. ';

interface Model {
  text: string;
  submitted: string | null;
}

// Empty or spaces only: Enter never submits these.
function isBlank(text: string): boolean {
  return /^ *$/.test(text);
}

// The reference model, written from requirements 9.1 and 9.2 and not from the module.
function modelKey(m: Model, key: string): Model {
  if (key === 'Enter') return isBlank(m.text) ? m : { text: m.text, submitted: m.text };
  if (key === 'Backspace') return m.text === '' ? m : { text: m.text.slice(0, -1), submitted: null };
  if (key.length === 1 && ALLOWED.includes(key) && m.text.length < NUMERIC_MAX_LENGTH) {
    return { text: m.text + key, submitted: null };
  }
  return m;
}

// Keys that type a character, the two editing keys, and keys the keypad must ignore.
const arbTyped = fc.constantFrom(...Array.from(ALLOWED));
const arbIgnored = fc.oneof(
  fc.constantFrom('a', 'Z', 'x', '-', '+', 'e', ',', 'Shift', 'Tab', 'Escape', 'ArrowLeft', 'Delete', '', '12', 'enter'),
  fc.string({ minLength: 0, maxLength: 3 }).filter((k) => k !== 'Enter' && k !== 'Backspace' && !(k.length === 1 && ALLOWED.includes(k))),
);
const arbKey = fc.oneof(
  { weight: 6, arbitrary: arbTyped },
  { weight: 2, arbitrary: fc.constant('Backspace') },
  { weight: 2, arbitrary: fc.constant('Enter') },
  { weight: 2, arbitrary: arbIgnored },
);

// Single keys mixed with bursts of typed characters long enough to fill the keypad.
const arbKeys = fc
  .array(
    fc.oneof(
      { weight: 5, arbitrary: arbKey.map((k): string[] => [k]) },
      { weight: 1, arbitrary: fc.array(arbTyped, { minLength: NUMERIC_MAX_LENGTH + 1, maxLength: NUMERIC_MAX_LENGTH + 4 }) },
      // Runs of spaces, so Enter meets spaces only texts.
      { weight: 2, arbitrary: fc.array(fc.constant(' '), { minLength: 1, maxLength: 4 }) },
    ),
    { maxLength: 25 },
  )
  .map((groups) => groups.flat());

// Up to 12 allowed characters, spaces included. Half the runs are spaces only (or empty) so that rule is exercised.
const arbAllowedText = fc.oneof(
  fc.array(arbTyped, { maxLength: NUMERIC_MAX_LENGTH }).map((chars) => chars.join('')),
  fc.integer({ min: 0, max: NUMERIC_MAX_LENGTH }).map((n) => ' '.repeat(n)),
);

function typeText(text: string): NumericEntry {
  return Array.from(text).reduce(typeKey, createNumericEntry());
}

function numericQuestion(answer: string): Question {
  return { id: 'n', type: 'numeric', difficulty: 1, skillTag: 's', prompt: 'p', explanation: 'e', answer, tolerance: 0 } as Question;
}

function accepts(answer: string, typed: string): boolean {
  const response = numericResponse(typeKey(typeText(typed), 'Enter'));
  expect(response).toBe(typed);
  return checkAnswer(numericQuestion(answer), response as string).correct;
}

describe('numeric entry properties', () => {
  // Feature: hollowmere-gameplay, Property 26: The rune keypad keeps what was typed
  // **Validates: Requirements 9.1, 9.2**
  it('text only holds allowed characters up to 12, edits follow the model, and other keys change nothing', () => {
    let submits = 0;
    let ignored = 0;
    let fullStops = 0;
    let blankEnters = 0;
    let spacesOnlyEnters = 0;

    fc.assert(
      fc.property(arbKeys, (keys) => {
        let state = createNumericEntry();
        let model: Model = { text: '', submitted: null };

        for (const key of keys) {
          const before = state;
          const modelBefore = model;
          state = typeKey(before, key);
          model = modelKey(modelBefore, key);

          // Same text and submission as the reference model after every key.
          expect(state.text).toBe(model.text);
          expect(state.submitted).toBe(model.submitted);
          expect(numericResponse(state)).toBe(model.submitted);

          // Only allowed characters, never more than 12.
          expect(state.text.length).toBeLessThanOrEqual(NUMERIC_MAX_LENGTH);
          for (const ch of state.text) expect(ALLOWED.includes(ch)).toBe(true);

          const typesChar = key.length === 1 && ALLOWED.includes(key);
          const isEdit = key === 'Backspace' || typesChar;

          // Accepted characters are appended in order, Backspace removes the last.
          if (typesChar && before.text.length < NUMERIC_MAX_LENGTH) {
            expect(state.text).toBe(before.text + key);
          }
          if (key === 'Backspace') expect(state.text).toBe(before.text.slice(0, -1));

          // A full keypad refuses further characters.
          if (typesChar && before.text.length >= NUMERIC_MAX_LENGTH) {
            fullStops += 1;
            expect(state).toBe(before);
          }

          // Other keys change nothing, and it is the same object.
          if (!isEdit && key !== 'Enter') {
            ignored += 1;
            expect(state).toBe(before);
          }

          // Enter submits exactly the typed text, unchanged, and never on an empty or spaces only text.
          if (key === 'Enter') {
            expect(state.text).toBe(before.text);
            if (isBlank(before.text)) {
              blankEnters += 1;
              if (before.text !== '') spacesOnlyEnters += 1;
              expect(state.submitted).toBeNull();
              expect(state).toBe(before);
            } else {
              submits += 1;
              expect(state.submitted).toBe(before.text);
            }
          }

          // Any edit that changes the text clears `submitted`.
          if (state.text !== before.text) expect(state.submitted).toBeNull();
          if (state.submitted !== null) expect(state.submitted).toBe(state.text);
        }
      }),
      { numRuns: 200 },
    );

    // The generator reaches the cases the property is about.
    expect(submits).toBeGreaterThan(0);
    expect(ignored).toBeGreaterThan(0);
    expect(fullStops).toBeGreaterThan(0);
    expect(blankEnters).toBeGreaterThan(0);
    expect(spacesOnlyEnters).toBeGreaterThan(0);
  });

  // Feature: hollowmere-gameplay, Property 26: The rune keypad keeps what was typed
  // **Validates: Requirements 9.1, 9.2**
  it('typing any allowed string up to 12 characters then Enter submits exactly that string', () => {
    fc.assert(
      fc.property(arbAllowedText, (text) => {
        const typed = typeText(text);
        expect(typed.text).toBe(text);
        expect(typed.submitted).toBeNull();

        const sent = typeKey(typed, 'Enter');
        if (isBlank(text)) {
          // Empty and spaces only texts never submit.
          expect(sent).toBe(typed);
          expect(numericResponse(sent)).toBeNull();
        } else {
          // No trimming: leading, trailing and inner spaces survive.
          expect(numericResponse(sent)).toBe(text);
          expect(sent.text).toBe(text);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 26: The rune keypad keeps what was typed
  // **Validates: Requirements 9.1, 9.2**
  it('the kit accepts fraction, mixed number and decimal forms exactly as typed', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 8 }), (k, zeros) => {
        // Equivalent fractions of 3/4: 3/4, 6/8, 9/12, ... 27/36.
        expect(accepts('3/4', `${3 * k}/${4 * k}`)).toBe(true);
        // Equivalent mixed numbers of 1 1/2 (which is 3/2): "1 1/2", "1 2/4", "1 3/6", ...
        expect(accepts('3/2', `1 ${k}/${2 * k}`)).toBe(true);
        // The decimal 0.75 with trailing zeros, against the fraction 3/4.
        expect(accepts('3/4', `0.75${'0'.repeat(zeros)}`)).toBe(true);
        // A different value is still wrong.
        expect(accepts('3/4', `${3 * k}/${4 * k + 1}`)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});
