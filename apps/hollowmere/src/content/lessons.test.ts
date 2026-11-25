import { describe, expect, it } from 'vitest';
import { bundledPackJson } from './bundled';
import { bundledLessons, lessonMeta } from './lessons';

describe('bundledLessons', () => {
  it('lists the three bundled lessons in picker order with their details', () => {
    expect(bundledLessons()).toEqual([
      { name: 'showcase-fractions', title: 'Fractions', subject: 'math', gradeBand: '5-6', questionCount: 14 },
      { name: 'solar-system', title: 'The Solar System', subject: 'science', gradeBand: '5-6', questionCount: 12 },
      { name: 'ancient-egypt', title: 'Ancient Egypt', subject: 'history', gradeBand: '5-6', questionCount: 12 },
    ]);
  });

  it('leaves out a pack that fails validatePack, so a broken pack is never offered', () => {
    const lessons = bundledLessons((name) => (name === 'solar-system' ? { id: 'solar-system' } : bundledPackJson(name)));
    expect(lessons.map((lesson) => lesson.name)).toEqual(['showcase-fractions', 'ancient-egypt']);
  });
});

describe('lessonMeta', () => {
  it('writes subject, grade and number of questions', () => {
    expect(lessonMeta({ name: 'solar-system', title: 'The Solar System', subject: 'science', gradeBand: '5-6', questionCount: 12 })).toBe(
      'Science, grade 5-6, 12 questions',
    );
  });
});
