import { describe, expect, it } from 'vitest';
import { bundledPackJson, playablePack, validatePack, type QuestionPack } from '../src/index';

function load(name: 'solar-system' | 'showcase-fractions'): QuestionPack {
  const result = validatePack(bundledPackJson(name));
  if (!result.ok) throw new Error('bundled pack is invalid');
  return result.pack;
}

describe('playablePack', () => {
  it('keeps only multiple choice and numeric questions and counts the rest', () => {
    const pack = load('solar-system');
    const result = playablePack(pack);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pack.questions.every((q) => q.type === 'multipleChoice' || q.type === 'numeric')).toBe(true);
    expect(result.skipped).toBe(3);
    expect(result.pack.questions.length + result.skipped).toBe(pack.questions.length);
    expect(validatePack(result.pack).ok).toBe(true);
  });

  it('skips nothing when every question is playable', () => {
    const only = load('showcase-fractions');
    const first = playablePack(only);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = playablePack(first.pack);
    expect(again.ok && again.skipped).toBe(0);
  });

  it('fails with messages when too few questions are left', () => {
    const result = playablePack(load('solar-system'), ['numeric']);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.messages.length).toBeGreaterThan(0);
  });
});
