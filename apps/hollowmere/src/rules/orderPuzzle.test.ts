import { describe, expect, it } from 'vitest';
import { createOrderPuzzle, isCandleLit, orderResponse, resetOrderPuzzle, shootCandle } from './orderPuzzle';

describe('orderPuzzle', () => {
  it('starts with every candle unlit', () => {
    expect(createOrderPuzzle(4)).toEqual({ size: 4, lit: [] });
    expect(createOrderPuzzle(0)).toEqual({ size: 0, lit: [] });
    expect(createOrderPuzzle(-3)).toEqual({ size: 0, lit: [] });
    expect(createOrderPuzzle(2.5)).toEqual({ size: 0, lit: [] });
  });

  it('lights candles in the order they are shot', () => {
    let p = createOrderPuzzle(3);
    p = shootCandle(p, 2);
    p = shootCandle(p, 0);
    expect(p.lit).toEqual([2, 0]);
    expect(isCandleLit(p, 2)).toBe(true);
    expect(isCandleLit(p, 1)).toBe(false);
  });

  it('gives no response until every candle is lit, then the lighting order', () => {
    let p = createOrderPuzzle(3);
    p = shootCandle(p, 1);
    expect(orderResponse(p)).toBeNull();
    p = shootCandle(p, 2);
    expect(orderResponse(p)).toBeNull();
    p = shootCandle(p, 0);
    expect(orderResponse(p)).toEqual([1, 2, 0]);
  });

  it('undoes the most recently lit candle', () => {
    let p = shootCandle(shootCandle(createOrderPuzzle(3), 0), 1);
    p = shootCandle(p, 1);
    expect(p.lit).toEqual([0]);
    expect(orderResponse(p)).toBeNull();
  });

  it('an undo of the last candle of a full row withdraws the response', () => {
    let p = createOrderPuzzle(2);
    p = shootCandle(shootCandle(p, 0), 1);
    expect(orderResponse(p)).toEqual([0, 1]);
    p = shootCandle(p, 1);
    expect(orderResponse(p)).toBeNull();
    expect(p.lit).toEqual([0]);
  });

  it('leaves an earlier lit candle alone', () => {
    const p = shootCandle(shootCandle(createOrderPuzzle(3), 0), 1);
    expect(shootCandle(p, 0)).toBe(p);
  });

  it('ignores items outside the row', () => {
    const p = createOrderPuzzle(3);
    expect(shootCandle(p, -1)).toBe(p);
    expect(shootCandle(p, 3)).toBe(p);
    expect(shootCandle(p, 1.5)).toBe(p);
    expect(shootCandle(p, Number.NaN)).toBe(p);
  });

  it('an empty row never answers', () => {
    expect(orderResponse(createOrderPuzzle(0))).toBeNull();
  });

  it('does not change the puzzle it was given', () => {
    const p = shootCandle(createOrderPuzzle(3), 0);
    shootCandle(p, 1);
    shootCandle(p, 0);
    expect(p).toEqual({ size: 3, lit: [0] });
  });

  it('resets every candle after a wrong answer', () => {
    const full = shootCandle(shootCandle(createOrderPuzzle(2), 1), 0);
    expect(resetOrderPuzzle(full)).toEqual({ size: 2, lit: [] });
    expect(full.lit).toEqual([1, 0]);
    const clear = createOrderPuzzle(2);
    expect(resetOrderPuzzle(clear)).toBe(clear);
  });
});
