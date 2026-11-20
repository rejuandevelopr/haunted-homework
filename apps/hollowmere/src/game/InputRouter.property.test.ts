import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createCardLock, show, step, tryDismiss } from '../rules/explanationLock';
import type { ScreenName } from '../rules/screenFlow';
import { InputRouter, type InputRouterHost } from './InputRouter';

type Op =
  | { readonly type: 'wrongAnswer' }
  | { readonly type: 'tick'; readonly dt: number }
  | { readonly type: 'key'; readonly code: string; readonly key: string; readonly repeat: boolean }
  | { readonly type: 'mouse'; readonly button: number };

const KEYS: readonly (readonly [string, string])[] = [
  ['Space', ' '],
  ['Digit1', '1'],
  ['Digit8', '8'],
  ['Digit0', '0'],
  ['KeyW', 'w'],
  ['KeyE', 'e'],
  ['Enter', 'Enter'],
  ['Backspace', 'Backspace'],
  ['Slash', '/'],
  ['ArrowLeft', 'ArrowLeft'],
  ['ArrowUp', 'ArrowUp'],
  ['Escape', 'Escape'],
  ['ShiftLeft', 'Shift'],
];

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 1, arbitrary: fc.constant<Op>({ type: 'wrongAnswer' }) },
  { weight: 3, arbitrary: fc.double({ min: 0, max: 1, noNaN: true }).map<Op>((dt) => ({ type: 'tick', dt })) },
  {
    weight: 5,
    arbitrary: fc
      .tuple(fc.constantFrom(...KEYS), fc.boolean())
      .map<Op>(([[code, key], repeat]) => ({ type: 'key', code, key, repeat })),
  },
  { weight: 4, arbitrary: fc.integer({ min: 0, max: 4 }).map<Op>((button) => ({ type: 'mouse', button })) },
);

describe('InputRouter properties', () => {
  // Feature: hollowmere-gameplay, Property 20: Input during the card never fires a shot
  // **Validates: Requirements 8.8**
  it('every event on the card is consumed and fires nothing, and the event that dismisses the card fires nothing', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 80 }), fc.boolean(), (ops, numeric) => {
        // The real card lock, driven in real time, behind a host that mirrors what Game does.
        const lock = createCardLock();
        let screen: ScreenName = 'playing';
        let fires = 0;
        const host: InputRouterHost = {
          screen: () => screen,
          pointerLocked: () => true, // a locked Escape never pauses, so the screen stays playing or explanation
          numericQuestion: () => numeric,
          onFire: () => {
            fires += 1;
          },
          onDigit: () => undefined,
          onKeypad: () => undefined,
          onCardDismiss: () => {
            if (tryDismiss(lock)) screen = 'playing';
          },
          onPause: () => undefined,
          onResume: () => undefined,
        };
        const router = new InputRouter(host);

        for (const op of ops) {
          if (op.type === 'wrongAnswer') {
            if (screen === 'playing') {
              screen = 'explanation';
              show(lock);
            }
            continue;
          }
          if (op.type === 'tick') {
            step(lock, op.dt);
            continue;
          }

          const screenBefore = screen;
          const firesBefore = fires;
          let prevented = false;
          const preventDefault = (): void => {
            prevented = true;
          };
          if (op.type === 'key') {
            router.keyDown({
              code: op.code,
              key: op.key,
              repeat: op.repeat,
              ctrlKey: false,
              metaKey: false,
              altKey: false,
              preventDefault,
            });
          } else {
            router.mouseDown({ button: op.button, preventDefault });
          }

          if (screenBefore === 'explanation') {
            // Received on the card: consumed, and no shot, whether or not it dismissed the card.
            expect(prevented).toBe(true);
            expect(fires).toBe(firesBefore);
          }
          if (screenBefore === 'explanation' && screen === 'playing') {
            // The dismissing event itself.
            expect(fires).toBe(firesBefore);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
