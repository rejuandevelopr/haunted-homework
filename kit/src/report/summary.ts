/**
 * Serialising a learning report: JSON for storage and a short text a teacher can paste.
 */
import { NOTHING_TO_REVISE, needsRevision, type LearningReport } from './buildReport';

/**
 * Serialise a report to JSON.
 *
 * @param report A report from `buildReport`.
 * @param space Spaces for indentation. Default 0 (one compact line).
 * @returns A JSON string. `JSON.parse` of it gives back an equal report.
 */
export function reportToJson(report: LearningReport, space = 0): string {
  return JSON.stringify(report, null, space);
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/**
 * Turn a report into a short plain text summary a teacher can paste into a message or document.
 *
 * @param report A report from `buildReport`.
 * @returns Several lines of text: totals, one line per skill and the weakest skills to revise. Only skills
 * under 80% are listed there. When there are none, the line is "Nothing to revise, great work".
 */
export function reportToText(report: LearningReport): string {
  const lines: string[] = [
    `Haunted Homework report: ${report.packTitle}`,
    `Topic: ${report.topic}`,
    `Answered ${report.answered}, correct ${report.correct} (${percent(report.accuracy)}). Score ${report.score}. Longest streak ${report.longestStreak}.`,
  ];
  if (!report.finished) lines.push('The session was not finished.');

  if (report.skills.length === 0) {
    lines.push('No questions were answered yet.');
    return lines.join('\n');
  }

  lines.push('', 'Skills:');
  for (const skill of report.skills) {
    lines.push(`- ${skill.skillTag}: ${skill.status} (${skill.correct}/${skill.attempts}, ${percent(skill.accuracy)})`);
  }

  // Only skills under 80%: a skill at 100% never shows up here.
  const revise = report.weakest.filter(needsRevision);
  lines.push('', 'Weakest skills:');
  if (revise.length === 0) lines.push(NOTHING_TO_REVISE);
  revise.forEach((skill, i) => {
    lines.push(`${i + 1}. ${skill.tip}`);
  });
  return lines.join('\n');
}
