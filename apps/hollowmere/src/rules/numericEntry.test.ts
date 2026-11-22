import { checkAnswer } from '@hlk/kit';
import type { Question } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import {
  NUMERIC_MAX_LENGTH,
  createNumericEntry,
  isNumericChar,
  numericResponse,
  resetNumericEntry,
  typeKey,
} from './numericEntry';
import type { NumericEntry } from './numericEntry';

function typeAll(keys: readonly string[], from: NumericEntry = createNumericEntry()): NumericEntry {
  return keys.reduce(typeKey, from);
}

function typeText(text: string, from?: NumericEntry): NumericEntry {
  return typeAll(Array.from(text), from);
}

describe('numericEntry', () => {
  it('starts empty with nothing submitted', () => {
    expect(createNumericEntry()).toEqual({ text: '', submitted: null });
    expect(NUMERIC_MAX_LENGTH).toBe(12);
  });

  it('appends digits, "/", "." and space', () => {
    expect(typeText('1 1/2').text).toBe('1 1/2');
    expect(typeText('0.75').text).toBe('0.75');
    expect(typeText('3/4').text).toBe('3/4');
  });

  it('ignores every other key and returns the same object', () => {
    const s = typeText('12');
    for (const key of ['a', 'Z', '-', '+', 'e', ',', '', '٣', '10', 'Shift', 'Escape', 'Tab', 'ArrowLeft', 'Spacebar']) {
      expect(typeKey(s, key), key).toBe(s);
    }
  });

  it('stops appending at NUMERIC_MAX_LENGTH and returns the same object', () => {
    const full = typeText('1'.repeat(NUMERIC_MAX_LENGTH));
    expect(full.text).toHaveLength(NUMERIC_MAX_LENGTH);
    expect(typeKey(full, '2')).toBe(full);
    expect(typeKey(full, '/')).toBe(full);
    expect(typeText('1'.repeat(NUMERIC_MAX_LENGTH + 5)).text).toBe('1'.repeat(NUMERIC_MAX_LENGTH));
  });

  it('Backspace removes the last character and does nothing on an empty text', () => {
    expect(typeKey(typeText('3/4'), 'Backspace').text).toBe('3/');
    const empty = createNumericEntry();
    expect(typeKey(empty, 'Backspace')).toBe(empty);
  });

  it('Backspace frees room when the keypad is full', () => {
    const full = typeText('1'.repeat(NUMERIC_MAX_LENGTH));
    expect(typeText('7', typeKey(full, 'Backspace')).text).toBe('1'.repeat(NUMERIC_MAX_LENGTH - 1) + '7');
  });

  it('Enter submits the typed text unchanged, keeping spaces', () => {
    for (const text of ['3/4', '1 1/2', '0.75', ' 1 ']) {
      expect(numericResponse(typeKey(typeText(text), 'Enter')), JSON.stringify(text)).toBe(text);
    }
  });

  it('Enter on an empty or spaces only text does not submit and returns the same object', () => {
    const empty = createNumericEntry();
    expect(typeKey(empty, 'Enter')).toBe(empty);
    expect(numericResponse(empty)).toBeNull();
    const cleared = typeKey(typeText('5'), 'Backspace');
    expect(typeKey(cleared, 'Enter')).toBe(cleared);
    for (const text of [' ', '  ']) {
      const blank = typeText(text);
      expect(blank.text).toBe(text);
      expect(typeKey(blank, 'Enter'), JSON.stringify(text)).toBe(blank);
      expect(numericResponse(typeKey(blank, 'Enter'))).toBeNull();
    }
    // Spaces can still be Backspaced.
    expect(typeKey(typeText('  '), 'Backspace').text).toBe(' ');
  });

  it('a second Enter returns the same object, and an edit clears the submission', () => {
    const sent = typeKey(typeText('3/4'), 'Enter');
    expect(typeKey(sent, 'Enter')).toBe(sent);
    expect(typeKey(sent, 'a')).toBe(sent);
    const edited = typeKey(sent, '5');
    expect(edited).toEqual({ text: '3/45', submitted: null });
    expect(typeKey(sent, 'Backspace')).toEqual({ text: '3/', submitted: null });
  });

  it('never changes the state it is given', () => {
    const s = typeText('1/2');
    const copy = { ...s };
    typeKey(s, '3');
    typeKey(s, 'Backspace');
    typeKey(s, 'Enter');
    expect(s).toEqual(copy);
  });

  it('isNumericChar accepts exactly the typed characters', () => {
    for (const key of '0123456789/. ') expect(isNumericChar(key), key).toBe(true);
    for (const key of ['a', '-', 'Enter', 'Backspace', '', '12']) expect(isNumericChar(key), key).toBe(false);
  });

  it('resetNumericEntry clears the keypad after a wrong answer, and keeps the same object when clear', () => {
    const sent = typeKey(typeText('3/4'), 'Enter');
    expect(resetNumericEntry(sent)).toEqual(createNumericEntry());
    expect(resetNumericEntry(typeText('1'))).toEqual(createNumericEntry());
    const empty = createNumericEntry();
    expect(resetNumericEntry(empty)).toBe(empty);
  });

  it('the kit parses the submitted forms', () => {
    const base = { id: 'n', difficulty: 1, skillTag: 's', prompt: 'p', explanation: 'e' };
    const ask = (answer: string | number, text: string) => {
      const question: Question = { ...base, type: 'numeric', answer, tolerance: 0 };
      const response = numericResponse(typeKey(typeText(text), 'Enter'));
      expect(response).not.toBeNull();
      return checkAnswer(question, response as string).correct;
    };
    expect(ask('3/4', '3/4')).toBe(true);
    expect(ask('3/2', '1 1/2')).toBe(true);
    expect(ask(0.75, '3/4')).toBe(true);
    expect(ask('3/4', '0.75')).toBe(true);
    expect(ask('3/4', '2/3')).toBe(false);
  });
});
