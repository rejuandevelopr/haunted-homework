// What the lesson picker shows for each bundled pack. Built from the validated pack, so a pack that
// fails `validatePack` is never listed.
import { validatePack } from '@hlk/kit';
import { bundledPackJson } from './bundled';
import { BUNDLED_NAMES, type BundledName } from './bundledNames';

/** One row of the lesson picker. */
export interface LessonEntry {
  /** The value for `?pack=`. */
  readonly name: BundledName;
  readonly title: string;
  readonly subject: string;
  readonly gradeBand: string;
  readonly questionCount: number;
}

/**
 * The bundled lessons in picker order. A pack that does not validate is left out.
 *
 * @param read Reads the raw JSON of a bundled pack. Tests pass a fake.
 */
export function bundledLessons(read: (name: BundledName) => unknown = bundledPackJson): LessonEntry[] {
  const entries: LessonEntry[] = [];
  for (const name of BUNDLED_NAMES) {
    const result = validatePack(read(name));
    if (!result.ok) continue;
    const { pack } = result;
    entries.push({ name, title: pack.title, subject: pack.subject, gradeBand: pack.gradeBand, questionCount: pack.questions.length });
  }
  return entries;
}

/**
 * A short line under a lesson title, for example "Science, grade 5-6, 12 questions".
 *
 * @param lesson A picker row.
 */
export function lessonMeta(lesson: LessonEntry): string {
  const subject = lesson.subject.charAt(0).toUpperCase() + lesson.subject.slice(1);
  return `${subject}, grade ${lesson.gradeBand}, ${lesson.questionCount} questions`;
}
