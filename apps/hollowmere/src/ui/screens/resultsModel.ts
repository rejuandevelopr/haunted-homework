// What the results screen shows, as plain data (design section 8, requirement 18). No DOM, so the
// numbers, labels and buttons can be tested without a browser. `ResultsScreen.ts` draws this model.
import type { LearningReport, SkillStatus } from '@hlk/kit';
import { accuracyPercent, starsFor } from '../../rules/stars';
import { formatScore } from '../hudModel';

/** The words shown for each kit skill status (requirement 18.3). */
export const STATUS_LABELS: Readonly<Record<SkillStatus, string>> = {
  mastered: 'Mastered',
  practising: 'Practising',
  'needs help': 'Needs help',
};

/** A skill is listed under "Skills to revise" only below this accuracy: 4 right out of 5 is enough. */
export const REVISE_BELOW_PERCENT = 80;

/** Shown under "Skills to revise" when no skill is under `REVISE_BELOW_PERCENT`. */
export const NOTHING_TO_REVISE = 'Nothing to revise, great work';

export type ResultsButtonId = 'playAgain' | 'share' | 'seance';

export interface ResultsButton {
  readonly id: ResultsButtonId;
  readonly label: string;
}

export interface ResultsSkillRow {
  readonly skillTag: string;
  readonly status: SkillStatus;
  /** "Mastered", "Practising" or "Needs help". */
  readonly label: string;
}

export interface ResultsWeakRow {
  readonly skillTag: string;
  readonly tip: string;
}

export interface ResultsModel {
  /** The score as shown, for example "1,450". */
  readonly score: string;
  /** Accuracy as a whole percent from 0 to 100. */
  readonly accuracyPercent: number;
  readonly longestStreak: number;
  readonly stars: 1 | 2 | 3;
  /** Every skill of the report, in report order. */
  readonly skills: readonly ResultsSkillRow[];
  /** The skills to revise with their tips, weakest first: only skills under 80 percent (`REVISE_BELOW`). */
  readonly weakest: readonly ResultsWeakRow[];
  /** What "Skills to revise" says when `weakest` is empty, or null when there are skills to list. */
  readonly nothingToRevise: string | null;
  /** The buttons in tab order. "Try Séance Tutor" is in the list only when `seanceHref` is set. */
  readonly buttons: readonly ResultsButton[];
  /** Where "Try Séance Tutor" goes, or null when the Séance Tutor is not available. */
  readonly seanceHref: string | null;
}

export interface ResultsOptions {
  /** `import.meta.env.VITE_SEANCE_URL`: empty or unset means the Séance Tutor is not available. */
  readonly seanceUrl: string | undefined;
  /** The id of a pack loaded from the API, or null for the built in showcase pack. */
  readonly remotePackId: string | null;
  /** Base for a relative `seanceUrl`. Defaults to the page address when there is one. */
  readonly base?: string;
}

/**
 * The address of the Séance Tutor with the same pack, or null when it is not available (requirements 18.9, 18.10).
 * An empty value, a value that is not a web address, or a value with another protocol gives null. A remote pack
 * adds `?pack=<packId>`; the showcase pack adds nothing, because the Séance Tutor loads it by default.
 */
export function seanceHref(seanceUrl: string | undefined, remotePackId: string | null, base?: string): string | null {
  const trimmed = (seanceUrl ?? '').trim();
  if (trimmed === '') return null;
  let url: URL;
  try {
    url = new URL(trimmed, base ?? (typeof location === 'undefined' ? undefined : location.href));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (remotePackId !== null) url.searchParams.set('pack', remotePackId);
  return url.toString();
}

/** Builds what the results screen shows from the kit report (requirements 18.2 to 18.4, 18.9, 18.10). */
export function buildResultsModel(report: LearningReport, options: ResultsOptions): ResultsModel {
  const href = seanceHref(options.seanceUrl, options.remotePackId, options.base);
  const buttons: ResultsButton[] = [
    { id: 'playAgain', label: 'Play again' },
    { id: 'share', label: 'Share report' },
  ];
  // The button is never created when the Séance Tutor is not available: no placeholder either.
  if (href !== null) buttons.push({ id: 'seance', label: 'Try Séance Tutor' });
  // Whole number maths, so exactly 80 percent is not hit by rounding: correct / attempts < 80 / 100.
  const weakest = report.weakest
    .filter((skill) => skill.correct * 100 < skill.attempts * REVISE_BELOW_PERCENT)
    .map((skill) => ({ skillTag: skill.skillTag, tip: skill.tip }));
  return {
    score: formatScore(report.score),
    accuracyPercent: accuracyPercent(report.accuracy),
    longestStreak: report.longestStreak,
    stars: starsFor(report.accuracy),
    skills: report.skills.map((skill) => ({
      skillTag: skill.skillTag,
      status: skill.status,
      label: STATUS_LABELS[skill.status],
    })),
    weakest,
    nothingToRevise: weakest.length === 0 ? NOTHING_TO_REVISE : null,
    buttons,
    seanceHref: href,
  };
}

/** The part of `navigator.clipboard` that "Share report" uses. */
export interface ClipboardLike {
  writeText(text: string): Promise<void>;
}

/**
 * Copies the report text. Resolves true when it was copied, and false when there is no clipboard or the copy was
 * refused (requirements 18.7, 18.8): the screen then shows the text in a selectable box. Never rejects.
 */
export async function copyReport(text: string, clipboard: ClipboardLike | null | undefined): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
