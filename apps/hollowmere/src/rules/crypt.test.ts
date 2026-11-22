import type { QuestionType } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { applyResult, createCrypt, CRYPT_PATH, exitOpen, routeQuestion, STATION_TYPE, type CryptState } from './crypt';

const open = (...ids: (typeof CRYPT_PATH)[number][]): CryptState =>
  ids.reduce((s, id) => applyResult(s, id, true), createCrypt());

describe('crypt', () => {
  it('has three stations along the path, one per puzzle type', () => {
    expect(CRYPT_PATH).toEqual(['orderDoor', 'matchDoor', 'numericAltar']);
    expect(STATION_TYPE).toEqual({ orderDoor: 'order', matchDoor: 'match', numericAltar: 'numeric' });
  });

  it('starts with every station closed and the exit closed', () => {
    const s = createCrypt();
    expect(Object.values(s.open)).toEqual([false, false, false]);
    expect(exitOpen(s)).toBe(false);
  });

  it('routes a question to the closed station of its own type', () => {
    const s = createCrypt();
    expect(routeQuestion(s, 'order')).toBe('orderDoor');
    expect(routeQuestion(s, 'match')).toBe('matchDoor');
    expect(routeQuestion(s, 'numeric')).toBe('numericAltar');
  });

  it('routes to the first closed station on the path when the own station is open', () => {
    expect(routeQuestion(open('orderDoor'), 'order')).toBe('matchDoor');
    expect(routeQuestion(open('matchDoor'), 'match')).toBe('orderDoor');
    expect(routeQuestion(open('numericAltar'), 'numeric')).toBe('orderDoor');
    expect(routeQuestion(open('orderDoor', 'matchDoor'), 'order')).toBe('numericAltar');
  });

  it('routes a multipleChoice fallback question to the first closed station on the path', () => {
    const mc: QuestionType = 'multipleChoice';
    expect(routeQuestion(createCrypt(), mc)).toBe('orderDoor');
    expect(routeQuestion(open('orderDoor'), mc)).toBe('matchDoor');
    expect(routeQuestion(open('orderDoor', 'matchDoor'), mc)).toBe('numericAltar');
  });

  it('opens a station on a correct answer and leaves the old state untouched', () => {
    const before = createCrypt();
    const after = applyResult(before, 'matchDoor', true);
    expect(after.open).toEqual({ orderDoor: false, matchDoor: true, numericAltar: false });
    expect(before.open.matchDoor).toBe(false);
  });

  it('keeps a station closed on a wrong answer', () => {
    const before = createCrypt();
    expect(applyResult(before, 'orderDoor', false)).toBe(before);
  });

  it('keeps an open station open on a wrong answer', () => {
    const before = open('orderDoor');
    expect(applyResult(before, 'orderDoor', false).open.orderDoor).toBe(true);
  });

  it('opens the exit when two stations are open, and not before', () => {
    expect(exitOpen(open('numericAltar'))).toBe(false);
    for (const pair of [
      ['orderDoor', 'matchDoor'],
      ['orderDoor', 'numericAltar'],
      ['matchDoor', 'numericAltar'],
    ] as const) {
      expect(exitOpen(open(...pair))).toBe(true);
    }
    expect(exitOpen(open('orderDoor', 'matchDoor', 'numericAltar'))).toBe(true);
  });
});
