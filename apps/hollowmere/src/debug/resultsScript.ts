import type { AnswerResponse, Question, QuestionType, SessionLogEntry, SessionState } from '@hlk/kit';
import { applyAnswer, enterNextZone, startRun, typesForNextPick } from '../rules/progress';

/*
 * The scripted answer list behind the dev `?screen=results` (design section 9.1). It plays a whole level
 * through the session host and the progress rules, with no input and no views, so a screenshot of the
 * results needs no play. Only `devTools.ts` imports it, so production builds never contain it.
 */

/** The part of `SessionHost` the script uses. */
export interface ScriptHost {
  readonly state: SessionState;
  answer(response: AnswerResponse, types: readonly QuestionType[]): SessionLogEntry;
}

/** A response that is right (or wrong) for a question of any type. */
export function scriptedResponse(question: Question, correct: boolean): AnswerResponse {
  switch (question.type) {
    case 'multipleChoice':
      return correct ? question.correctIndex : (question.correctIndex + 1) % question.options.length;
    case 'numeric':
      return correct ? question.answer : 'not a number';
    case 'order':
      return correct ? question.correctOrder : [];
    case 'match':
      return correct ? Object.fromEntries(question.pairs.map((pair) => [pair.left, pair.right])) : {};
  }
}

/** Most answers a scripted run gives before it gives up (a guard against an endless loop). */
const MAX_SCRIPT_ANSWERS = 200;

/**
 * Answers the session until the last zone of the level is complete: `wrongFirst` wrong answers, then right
 * answers only. The zone type filters and the zone quotas are the real ones.
 * @returns The number of answers given.
 */
export function playScriptedRun(host: ScriptHost, wrongFirst: number): number {
  let progress = startRun();
  let wrongLeft = Math.max(0, Math.floor(wrongFirst));
  let given = 0;
  while (!progress.levelComplete) {
    const question = host.state.current?.question;
    if (question === undefined || given >= MAX_SCRIPT_ANSWERS) throw new Error('The scripted run did not reach the end of the level.');
    const correct = wrongLeft === 0;
    if (!correct) wrongLeft -= 1;
    const entry = host.answer(scriptedResponse(question, correct), typesForNextPick(progress, correct));
    given += 1;
    const applied = applyAnswer(progress, entry.correct);
    progress = applied.outcome === 'zoneComplete' ? enterNextZone(applied.progress) : applied.progress;
  }
  return given;
}
