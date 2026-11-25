// Feature: lesson-studio-backend, Property 1: stored packs always validate
import { isPlainHttpsUrl, validatePack } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import fractionsPack from '../../kit/test/fixtures/fractions-grade5.json';
import { FakeDb } from './fakeDb';
import { PACK_ID_PATTERN, createSaveHandler } from './packHandlers';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Pack = Record<string, any>;

const BAD_LINKS = [
  'http://example.org/a',
  'javascript:alert(1)',
  'data:text/html,x',
  'https://user:pw@example.org/',
  'https://localhost/x',
  'ftp://example.org/y',
  'https://example.org/fine',
];

/** Small damages to a good pack. Some keep it valid, most break one rule. */
const MUTATIONS: ((pack: Pack, n: number) => void)[] = [
  (p, n) => void (p.questions = p.questions.slice(0, n % 14)),
  (p, n) => void (p.questions[n % p.questions.length] && (p.questions[n % p.questions.length].correctIndex = 50)),
  (p, n) => void (p.questions[n % p.questions.length] && (p.questions[n % p.questions.length].explanation = '')),
  (p, n) => void (p.questions[n % p.questions.length] && (p.questions[n % p.questions.length].prompt = 'x'.repeat(300))),
  (p, n) => void (p.questions[n % p.questions.length] && (p.questions[n % p.questions.length].id = p.questions[0].id)),
  (p, n) => void (p.questions[n % p.questions.length] && (p.questions[n % p.questions.length].extra = true)),
  (p, n) => void (p.questions[n % p.questions.length] && (p.questions[n % p.questions.length].difficulty = 9)),
  (p) => void p.questions.forEach((q: Pack) => (q.difficulty = 3)),
  (p, n) => void (p.questions[n % p.questions.length]?.options && (p.questions[n % p.questions.length].options[1] = p.questions[n % p.questions.length].options[0])),
  (p, n) => void (p.questions[n % p.questions.length]?.correctOrder && (p.questions[n % p.questions.length].correctOrder = [0, 0])),
  (p, n) => void (p.questions[n % p.questions.length]?.type === 'numeric' && (p.questions[n % p.questions.length].answer = 'not a number')),
  (p) => void (p.title = ''),
  (p) => void (p.subject = 'cooking'),
  (p) => void (p.gradeBand = 'five'),
  (p) => void delete p.topic,
  (p) => void (p.sources = []),
  (p, n) => void (p.sources = [{ title: 'Source', url: BAD_LINKS[n % BAD_LINKS.length], license: 'CC BY' }]),
  (p) => void (p.unknownField = 1),
  (p, n) => void (p.id = n % 2 === 0 ? 'client-chosen' : ''),
];

const arbMutatedBody = fc
  .array(fc.tuple(fc.nat(MUTATIONS.length - 1), fc.nat(1000)), { maxLength: 3 })
  .map((steps) => {
    const pack = structuredClone(fractionsPack) as Pack;
    for (const [which, n] of steps) MUTATIONS[which]?.(pack, n);
    return { pack };
  });

const arbBody = fc.oneof(
  { weight: 6, arbitrary: arbMutatedBody },
  { weight: 1, arbitrary: fc.jsonValue().map((value) => ({ pack: value })) },
  { weight: 1, arbitrary: fc.jsonValue() },
);

describe('save handler (property)', () => {
  it('Property 1: whatever it stores passes validatePack, and whatever it refuses is not stored', async () => {
    let saved = 0;
    let refused = 0;
    await fc.assert(
      fc.asyncProperty(arbBody, async (body) => {
        const db = new FakeDb();
        const save = createSaveHandler({ db, now: () => new Date('2026-11-26T10:00:00Z'), ipHashSalt: 'salt' });
        const response = await save(
          new Request('https://example.com/api/pack', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.7' },
            body: JSON.stringify(body),
          }),
        );
        if (response.status === 201) {
          saved += 1;
          const { id } = (await response.json()) as { id: string };
          expect(id).toMatch(PACK_ID_PATTERN);
          expect(db.packs.size).toBe(1);
          const stored = db.packs.get(id) as { id: string; sources: { url: string }[] };
          expect(validatePack(stored).ok).toBe(true);
          expect(stored.id).toBe(id);
          expect(stored.sources.every((source) => isPlainHttpsUrl(source.url))).toBe(true);
        } else {
          refused += 1;
          expect([400, 422]).toContain(response.status);
          expect(db.packs.size).toBe(0);
        }
      }),
      { numRuns: 300 },
    );
    // The generator must reach both outcomes, or the property proves nothing.
    expect(saved).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });
});
