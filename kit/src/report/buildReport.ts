/**
 * Learning report.
 *
 * The report is derived, never stored: `buildReport` reads the answer log of a
 * session (`state.log`) and counts attempts and right answers per `skillTag`.
 * The result is plain data, so it can go through `JSON.stringify` and back.
 *
 * Skill status:
 * - `mastered`: accuracy of 80% or more with at least 3 attempts.
 * - `needs help`: accuracy under 50%.
 * - `practising`: everything else.
 *
 * Every answer in the log counts as an attempt, comebacks included.
 */
import type { SessionState } from '../engine/session';

/** Attempts a skill needs before it can be `mastered`. */
export const MASTERED_MIN_ATTEMPTS = 3;
/** How many skills are listed in `LearningReport.weakest`. */
export const WEAKEST_COUNT = 3;

/** A skill is worth revising only below this accuracy, in percent. 80% or more is not listed. */
export const REVISE_BELOW_PERCENT = 80;

/** What a report says in place of the revision list when no skill is under `REVISE_BELOW_PERCENT`. */
export const NOTHING_TO_REVISE = 'Nothing to revise, great work';

/** How well the player knows a skill. */
export type SkillStatus = 'mastered' | 'practising' | 'needs help';

/** Results for one skill. */
export interface SkillReport {
  /** The skill tag written on the questions. */
  readonly skillTag: string;
  /** Answers given to questions of this skill. */
  readonly attempts: number;
  /** Right answers among the attempts. */
  readonly correct: number;
  /** `correct / attempts`, from 0 to 1. */
  readonly accuracy: number;
  /** Status derived from accuracy and attempts. */
  readonly status: SkillStatus;
}

/** One of the weakest skills, with a one line revision tip. */
export interface WeakSkill extends SkillReport {
  /** One line of advice. It uses the explanation of a missed question when there is one. */
  readonly tip: string;
}

/** The learning report of one session. Plain data. */
export interface LearningReport {
  /** Id of the pack that was played. */
  readonly packId: string;
  /** Title of the pack. */
  readonly packTitle: string;
  /** Topic of the pack. */
  readonly topic: string;
  /** `true` when the session was finished when the report was built. */
  readonly finished: boolean;
  /** Total answers given. */
  readonly answered: number;
  /** Total right answers. */
  readonly correct: number;
  /** `correct / answered`, from 0 to 1 (0 when nothing was answered). */
  readonly accuracy: number;
  /** Final score. */
  readonly score: number;
  /** Longest run of right answers. */
  readonly longestStreak: number;
  /** One entry per skill that was attempted, in the order the skills first appeared. */
  readonly skills: readonly SkillReport[];
  /** Up to three weakest skills, weakest first, each with a tip. */
  readonly weakest: readonly WeakSkill[];
}

/**
 * Status of a skill from its counts.
 *
 * Uses whole number maths so that exactly 80% and exactly 50% are not hit by rounding.
 *
 * @param attempts Answers given (0 or more).
 * @param correct Right answers (0 to `attempts`).
 * @returns `mastered` at 80% or more with 3 or more attempts, `needs help` under 50%, otherwise `practising`.
 */
export function skillStatus(attempts: number, correct: number): SkillStatus {
  if (attempts >= MASTERED_MIN_ATTEMPTS && correct * 5 >= attempts * 4) return 'mastered';
  if (correct * 2 < attempts) return 'needs help';
  return 'practising';
}

/**
 * Whether a skill belongs under "skills to revise": its accuracy is under 80%.
 *
 * Uses whole number maths so that exactly 80% is not hit by rounding. A skill at 100% is never listed.
 *
 * @param skill Any object with `attempts` (1 or more) and `correct` (0 to `attempts`), such as a `SkillReport`.
 * @returns `true` when `correct / attempts` is under 80%.
 */
export function needsRevision(skill: Pick<SkillReport, 'attempts' | 'correct'>): boolean {
  return skill.correct * 100 < skill.attempts * REVISE_BELOW_PERCENT;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function revisionTip(state: SessionState, skillTag: string, status: SkillStatus): string {
  // The most recent missed question of this skill gives the most useful advice.
  let missedId: string | undefined;
  for (const entry of state.log) {
    if (entry.skillTag === skillTag && !entry.correct) missedId = entry.questionId;
  }
  const missed = missedId === undefined ? undefined : state.pack.questions.find((q) => q.id === missedId);
  if (missed !== undefined) {
    const explanation = oneLine(missed.explanation);
    if (explanation.length > 0) return `Revise ${skillTag}: ${explanation}`;
  }
  if (status === 'mastered') return `Keep ${skillTag} fresh with a quick practice now and then.`;
  return `Practise ${skillTag} with a few more questions.`;
}

function compareWeakest(a: SkillReport, b: SkillReport): number {
  if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
  // With equal accuracy, more attempts is stronger evidence of a real gap.
  if (a.attempts !== b.attempts) return b.attempts - a.attempts;
  return a.skillTag < b.skillTag ? -1 : a.skillTag > b.skillTag ? 1 : 0;
}

/**
 * Build the learning report from a session.
 *
 * Works on a finished or a running session. Skills that were never asked are not listed.
 *
 * @param session The session state, finished or not.
 * @returns The report: totals, one entry per skill and the three weakest skills with tips.
 */
export function buildReport(session: SessionState): LearningReport {
  const counts = new Map<string, { attempts: number; correct: number }>();
  let correctTotal = 0;
  for (const entry of session.log) {
    const count = counts.get(entry.skillTag) ?? { attempts: 0, correct: 0 };
    count.attempts += 1;
    if (entry.correct) {
      count.correct += 1;
      correctTotal += 1;
    }
    counts.set(entry.skillTag, count);
  }

  const skills: SkillReport[] = [...counts].map(([skillTag, { attempts, correct }]) => ({
    skillTag,
    attempts,
    correct,
    accuracy: correct / attempts,
    status: skillStatus(attempts, correct),
  }));

  const weakest: WeakSkill[] = [...skills]
    .sort(compareWeakest)
    .slice(0, WEAKEST_COUNT)
    .map((skill) => ({ ...skill, tip: revisionTip(session, skill.skillTag, skill.status) }));

  const answered = session.log.length;
  return {
    packId: session.pack.id,
    packTitle: session.pack.title,
    topic: session.pack.topic,
    finished: session.status === 'finished',
    answered,
    correct: correctTotal,
    accuracy: answered === 0 ? 0 : correctTotal / answered,
    score: session.score,
    longestStreak: session.longestStreak,
    skills,
    weakest,
  };
}
