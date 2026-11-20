import { describe, expect, it } from 'vitest';
import type { ScreenName } from '../rules/screenFlow';
import { InputRouter, type InputRouterHost, type RoutedKeyEvent, type RoutedMouseEvent } from './InputRouter';

interface Calls {
  fire: number;
  digits: number[];
  keypad: string[];
  dismiss: number;
  pause: number;
  resume: number;
}

function makeHost(initial: ScreenName): { host: InputRouterHost; calls: Calls; set: (s: ScreenName) => void; flags: { locked: boolean; numeric: boolean } } {
  let screen: ScreenName = initial;
  const flags = { locked: true, numeric: false };
  const calls: Calls = { fire: 0, digits: [], keypad: [], dismiss: 0, pause: 0, resume: 0 };
  const host: InputRouterHost = {
    screen: () => screen,
    pointerLocked: () => flags.locked,
    numericQuestion: () => flags.numeric,
    onFire: () => {
      calls.fire += 1;
    },
    onDigit: (n) => {
      calls.digits.push(n);
    },
    onKeypad: (key) => {
      calls.keypad.push(key);
    },
    onCardDismiss: () => {
      calls.dismiss += 1;
    },
    onPause: () => {
      calls.pause += 1;
    },
    onResume: () => {
      calls.resume += 1;
    },
  };
  return {
    host,
    calls,
    flags,
    set: (s) => {
      screen = s;
    },
  };
}

function key(code: string, extra: Partial<RoutedKeyEvent> = {}): RoutedKeyEvent & { prevented: boolean } {
  const event = {
    code,
    key: extra.key ?? code,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    prevented: false,
    ...extra,
    preventDefault() {
      event.prevented = true;
    },
  };
  return event;
}

function mouse(button = 0): RoutedMouseEvent & { prevented: boolean } {
  const event = {
    button,
    prevented: false,
    preventDefault() {
      event.prevented = true;
    },
  };
  return event;
}

describe('InputRouter in play', () => {
  it('fires on the left mouse button and on Space, and ignores other buttons', () => {
    const { host, calls } = makeHost('playing');
    const router = new InputRouter(host);
    router.mouseDown(mouse(0));
    router.keyDown(key('Space', { key: ' ' }));
    router.mouseDown(mouse(2));
    expect(calls.fire).toBe(2);
  });

  it('ignores a repeated Space (onFire ignores event.repeat)', () => {
    const { host, calls } = makeHost('playing');
    const router = new InputRouter(host);
    const held = key('Space', { key: ' ', repeat: true });
    router.keyDown(held);
    expect(calls.fire).toBe(0);
    expect(held.prevented).toBe(true);
  });

  it('sends Digit1 to Digit8 to onDigit and ignores Digit9, Digit0 and the numpad', () => {
    const { host, calls } = makeHost('playing');
    const router = new InputRouter(host);
    for (const code of ['Digit1', 'Digit8', 'Digit9', 'Digit0', 'Numpad3']) router.keyDown(key(code));
    expect(calls.digits).toEqual([1, 8]);
  });

  it('types on the keypad instead of firing or picking while the question is numeric', () => {
    const { host, calls, flags } = makeHost('playing');
    flags.numeric = true;
    const router = new InputRouter(host);
    router.keyDown(key('Digit3', { key: '3' }));
    router.keyDown(key('Space', { key: ' ' }));
    router.keyDown(key('Slash', { key: '/' }));
    router.keyDown(key('Backspace', { key: 'Backspace' }));
    router.keyDown(key('Enter', { key: 'Enter' }));
    expect(calls.keypad).toEqual(['3', ' ', '/', 'Backspace', 'Enter']);
    expect(calls.fire).toBe(0);
    expect(calls.digits).toEqual([]);
  });

  it('keeps firing with the mouse during a numeric question', () => {
    const { host, calls, flags } = makeHost('playing');
    flags.numeric = true;
    new InputRouter(host).mouseDown(mouse(0));
    expect(calls.fire).toBe(1);
  });

  it('turns with the held arrow keys: left and up are positive, opposite keys cancel, keyup clears', () => {
    const { host } = makeHost('playing');
    const router = new InputRouter(host);
    router.keyDown(key('ArrowLeft'));
    router.keyDown(key('ArrowUp'));
    expect([router.turnYaw, router.turnPitch]).toEqual([1, 1]);
    router.keyDown(key('ArrowRight'));
    expect(router.turnYaw).toBe(0);
    router.keyUp({ code: 'ArrowLeft' });
    expect(router.turnYaw).toBe(-1);
    router.keyDown(key('ArrowDown'));
    expect(router.turnPitch).toBe(0);
    router.keyUp({ code: 'ArrowRight' });
    router.keyUp({ code: 'ArrowUp' });
    router.keyUp({ code: 'ArrowDown' });
    expect([router.turnYaw, router.turnPitch]).toEqual([0, 0]);
  });

  it('does not treat a shortcut with Ctrl, Meta or Alt as game input', () => {
    const { host, calls } = makeHost('playing');
    const router = new InputRouter(host);
    router.keyDown(key('Space', { key: ' ', ctrlKey: true }));
    router.keyDown(key('Digit1', { metaKey: true }));
    router.keyDown(key('ArrowLeft', { altKey: true }));
    expect(calls.fire).toBe(0);
    expect(calls.digits).toEqual([]);
    expect(router.turnYaw).toBe(0);
  });
});

describe('InputRouter pausing', () => {
  it('Escape pauses only without the pointer lock', () => {
    const { host, calls, flags } = makeHost('playing');
    const router = new InputRouter(host);
    router.keyDown(key('Escape'));
    expect(calls.pause).toBe(0);
    flags.locked = false;
    router.keyDown(key('Escape'));
    expect(calls.pause).toBe(1);
  });

  it('a lost pointer lock, a blur and a hidden tab pause in play and on the card, and nowhere else', () => {
    const { host, calls, set } = makeHost('playing');
    const router = new InputRouter(host);
    router.lockChanged(false);
    router.blur();
    router.hidden();
    set('explanation');
    router.lockChanged(false);
    expect(calls.pause).toBe(4);
    router.lockChanged(true);
    for (const screen of ['title', 'paused', 'settings', 'results', 'zoneTransition', 'victory'] as const) {
      set(screen);
      router.lockChanged(false);
      router.blur();
    }
    expect(calls.pause).toBe(4);
  });

  it('a blur lets go of held arrow keys', () => {
    const { host } = makeHost('playing');
    const router = new InputRouter(host);
    router.keyDown(key('ArrowLeft'));
    router.blur();
    expect(router.turnYaw).toBe(0);
  });

  it('Escape on the pause screen resumes', () => {
    const { host, calls } = makeHost('paused');
    const router = new InputRouter(host);
    router.keyDown(key('Escape'));
    expect(calls.resume).toBe(1);
  });

  it('routes nothing in the menus and on the title screen', () => {
    const { host, calls, set } = makeHost('title');
    const router = new InputRouter(host);
    for (const screen of ['title', 'settings', 'confirmRestart', 'results', 'loading', 'error'] as const) {
      set(screen);
      router.keyDown(key('Space', { key: ' ' }));
      router.keyDown(key('Digit1'));
      router.mouseDown(mouse(0));
    }
    expect(calls.fire).toBe(0);
    expect(calls.digits).toEqual([]);
    expect(calls.dismiss).toBe(0);
  });
});

describe('InputRouter on the explanation card', () => {
  it('sends every key and click to the card, consumes it and never fires', () => {
    const { host, calls } = makeHost('explanation');
    const router = new InputRouter(host);
    const events = [key('Space', { key: ' ' }), key('KeyW'), key('Digit2'), mouse(0), mouse(2)];
    for (const event of events) {
      if ('code' in event) router.keyDown(event);
      else router.mouseDown(event);
      expect(event.prevented).toBe(true);
    }
    expect(calls.dismiss).toBe(5);
    expect(calls.fire).toBe(0);
    expect(calls.digits).toEqual([]);
  });

  it('a key held while the card appears does not dismiss it by repeating', () => {
    const { host, calls } = makeHost('explanation');
    const router = new InputRouter(host);
    const held = key('KeyW', { repeat: true });
    router.keyDown(held);
    expect(held.prevented).toBe(true);
    expect(calls.dismiss).toBe(0);
  });
});
