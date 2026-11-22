import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createOrderPuzzle, isCandleLit, orderResponse, shootCandle, type OrderPuzzle } from './orderPuzzle';

// A row size from 2 to 8, and a sequence of shots. Shots reach one step past each end of the row, so the
// "item outside the row changes nothing" path is mixed in with the normal ones.
const arbRow = fc
  .integer({ min: 2, max: 8 })
  .chain((size) => fc.record({ size: fc.constant(size), shots: fc.array(fc.integer({ min: -1, max: size }), { maxLength: 60 }) }));

describe('order puzzle properties', () => {
  // Feature: hollowmere-gameplay, Property 24: The candle row submits the lighting order
  // **Validates: Requirements 9.3, 9.4**
  it('the candle row submits the lighting order, and an undo never sends a kit answer and never costs wax', () => {
    fc.assert(
      fc.property(arbRow, ({ size, shots }) => {
        let puzzle = createOrderPuzzle(size);
        // The model: the candles currently lit, in the order they were lit.
        const model: number[] = [];
        // What a recording host sees: one entry for each `orderResponse` that is not null after a shot.
        // The module has no wax and no answer call, so a wax cost or a kit answer can only come from
        // the puzzle being read as a response, which is what the host records here.
        const sent: (readonly number[])[] = [];

        for (const item of shots) {
          const before: OrderPuzzle = puzzle;
          const inRow = Number.isInteger(item) && item >= 0 && item < size;
          const isUndo = inRow && model.length > 0 && model[model.length - 1] === item;

          if (isUndo) model.pop();
          else if (inRow && !model.includes(item)) model.push(item);

          puzzle = shootCandle(puzzle, item);

          // The state only ever holds the size and the lit order: there is no wax in it.
          expect(Object.keys(puzzle).sort()).toEqual(['lit', 'size']);
          expect(puzzle.size).toBe(size);

          // `lit` never holds an index twice, every index is in the row, and it follows the model.
          expect(new Set(puzzle.lit).size).toBe(puzzle.lit.length);
          for (const i of puzzle.lit) expect(i >= 0 && i < size && Number.isInteger(i)).toBe(true);
          expect(puzzle.lit).toEqual(model);
          for (let i = 0; i < size; i += 1) expect(isCandleLit(puzzle, i)).toBe(model.includes(i));

          // The response is null until every candle is lit, then it is the lighting order (a permutation).
          const response = orderResponse(puzzle);
          if (model.length < size) {
            expect(response).toBeNull();
          } else {
            expect(response).toEqual(model);
            expect([...(response ?? [])].sort((a, b) => a - b)).toEqual(Array.from({ length: size }, (_, i) => i));
          }

          if (isUndo) {
            // Shooting the most recently lit candle removes only it: the others keep their place and order.
            expect(puzzle.lit).toEqual(before.lit.slice(0, -1));
            expect(isCandleLit(puzzle, item)).toBe(false);
            // An undo leaves the row one candle short, so there is nothing to send to the kit.
            expect(orderResponse(puzzle)).toBeNull();
          } else if (inRow && !before.lit.includes(item)) {
            // A new candle is appended and the earlier ones are untouched.
            expect(puzzle.lit).toEqual([...before.lit, item]);
          } else {
            // A shot on an earlier lit candle or outside the row changes nothing.
            expect(puzzle).toBe(before);
          }

          // The recording host: it sends only when the row is full after a shot that is not an undo.
          const r = orderResponse(puzzle);
          if (!isUndo && r !== null) sent.push(r);
          if (isUndo) expect(r).toBeNull();
        }

        // Every recorded answer was a full lighting order, and none came from a row that was not full.
        for (const answer of sent) {
          expect(answer).toHaveLength(size);
          expect(new Set(answer).size).toBe(size);
        }
      }),
      { numRuns: 300 },
    );
  });

  // Feature: hollowmere-gameplay, Property 24: The candle row submits the lighting order
  // **Validates: Requirements 9.3, 9.4**
  it('shooting the most recently lit candle of a full row withdraws the answer and leaves the rest lit', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 8 }).chain((size) =>
          fc.record({
            size: fc.constant(size),
            order: fc.shuffledSubarray(Array.from({ length: size }, (_, i) => i), { minLength: size, maxLength: size }),
          }),
        ),
        ({ size, order }) => {
          let puzzle = createOrderPuzzle(size);
          for (const item of order) puzzle = shootCandle(puzzle, item);
          expect(orderResponse(puzzle)).toEqual(order);

          const last = order[order.length - 1] as number;
          const undone = shootCandle(puzzle, last);
          expect(orderResponse(undone)).toBeNull();
          expect(undone.lit).toEqual(order.slice(0, -1));
          expect(isCandleLit(undone, last)).toBe(false);
          for (const i of order.slice(0, -1)) expect(isCandleLit(undone, i)).toBe(true);

          // Lighting it again gives the same full order back.
          expect(orderResponse(shootCandle(undone, last))).toEqual(order);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('order puzzle property: unit examples', () => {
  it('two candles: light, light, undo, light gives the order in which they stand lit', () => {
    let p = createOrderPuzzle(2);
    p = shootCandle(p, 1);
    p = shootCandle(p, 0);
    expect(orderResponse(p)).toEqual([1, 0]);
    p = shootCandle(p, 0);
    expect(orderResponse(p)).toBeNull();
    p = shootCandle(p, 0);
    expect(orderResponse(p)).toEqual([1, 0]);
  });
});
