/**
 * Content filter rule: runs the unsafe word filter over every text in the pack.
 */
import { findUnsafeWords } from '../contentFilter';
import type { QuestionPack } from '../../schema/pack';
import type { ValidationError, ValidationRule } from '../types';

/** Every piece of player facing text in a pack, with its path. */
function collectTexts(pack: QuestionPack): Array<{ path: string; text: string }> {
  const texts: Array<{ path: string; text: string }> = [
    { path: 'title', text: pack.title },
    { path: 'topic', text: pack.topic },
  ];
  pack.sources.forEach((s, i) => texts.push({ path: `sources[${i}].title`, text: s.title }));
  pack.questions.forEach((q, i) => {
    const base = `questions[${i}]`;
    texts.push({ path: `${base}.prompt`, text: q.prompt });
    texts.push({ path: `${base}.explanation`, text: q.explanation });
    switch (q.type) {
      case 'multipleChoice':
        q.options.forEach((o, k) => texts.push({ path: `${base}.options[${k}]`, text: o }));
        for (const [key, reason] of Object.entries(q.distractorReasons)) {
          texts.push({ path: `${base}.distractorReasons.${key}`, text: reason });
        }
        break;
      case 'numeric':
        if (typeof q.answer === 'string') texts.push({ path: `${base}.answer`, text: q.answer });
        break;
      case 'order':
        q.items.forEach((o, k) => texts.push({ path: `${base}.items[${k}]`, text: o }));
        break;
      case 'match':
        q.pairs.forEach((p, k) => {
          texts.push({ path: `${base}.pairs[${k}].left`, text: p.left });
          texts.push({ path: `${base}.pairs[${k}].right`, text: p.right });
        });
        break;
    }
  });
  return texts;
}

/**
 * Rejects packs whose titles, questions, options, explanations or sources contain
 * words that are unsafe for children.
 *
 * @param pack A structurally valid pack.
 * @returns One error per text that contains an unsafe word.
 */
export const contentSafetyRule: ValidationRule = (pack) => {
  const errors: ValidationError[] = [];
  for (const { path, text } of collectTexts(pack)) {
    const found = findUnsafeWords(text);
    if (found.length > 0) {
      errors.push({
        code: 'unsafe-content',
        path,
        message: `${path}: contains ${found.length === 1 ? 'a word' : 'words'} that ${found.length === 1 ? 'is' : 'are'} not suitable for children ("${found.join('", "')}"). Please reword it.`,
      });
    }
  }
  return errors;
};
