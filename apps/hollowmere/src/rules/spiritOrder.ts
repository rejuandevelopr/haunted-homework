// Pure: where the right spirits of a `match` question stand (design 4, `QuestionPresenter`, requirement 9.5).
// The right spirits are shuffled with the app generator, a small generator the presenter seeds from the run
// seed, so the session generator is never touched. No DOM, no three.js.
import { randomInt, seedToState } from '@hlk/kit';

/**
 * The pair index of the right spirit at each position from the left, for `pairs` pairs: a permutation of
 * 0 to `pairs - 1` made by a Fisher Yates shuffle that draws from the kit generator with its own state
 * (`seed`). The same seed and size give the same order. With two or more pairs the result is never the
 * identity, so a right spirit never stands exactly under its left partner by default. A size that is not a
 * whole number of at least 0 gives an empty list.
 */
export function rightOrderFor(seed: number, pairs: number): number[] {
  const n = Number.isInteger(pairs) && pairs > 0 ? pairs : 0;
  const order = Array.from({ length: n }, (_, i) => i);
  let state = seedToState(seed);
  for (let i = n - 1; i > 0; i -= 1) {
    const draw = randomInt(state, i + 1);
    state = draw.state;
    const j = draw.value;
    const held = order[i]!;
    order[i] = order[j]!;
    order[j] = held;
  }
  if (n >= 2 && order.every((value, i) => value === i)) {
    order[0] = 1;
    order[1] = 0;
  }
  return order;
}
