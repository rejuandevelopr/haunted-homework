// Pure rules for the Ghost Flashlight scene. No DOM.
import type { FlowState } from '../game/flow';

/**
 * Whether the friendly ghost may be on screen. Only after the player chose and was right: never while a
 * question waits, while the planchette-less beam is moving to an answer, after a wrong answer, or at the end.
 * The view builds the ghost only when this is true, so the ghost cannot appear before a choice.
 */
export function ghostVisible(state: Pick<FlowState, 'phase' | 'answered'>): boolean {
  return state.phase === 'right' && state.answered !== null && state.answered.correct;
}

/** Whether a dust puff belongs on screen: only right after a wrong answer, while the hint shows. */
export function puffVisible(state: Pick<FlowState, 'phase' | 'answered'>): boolean {
  return state.phase === 'hint' && state.answered !== null && !state.answered.correct;
}
