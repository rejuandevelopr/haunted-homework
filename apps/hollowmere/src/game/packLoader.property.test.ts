import { validatePack } from '@hlk/kit';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import showcase from '@hlk/kit/content/showcase-fractions.json';
import { isBundledName } from '../content/bundledNames';
import { PACK_ID_PATTERN, resolvePackRequest } from '../rules/packRequest';
import { loadPack, MAX_PACK_BYTES } from './packLoader';

type Json = Record<string, unknown>;

/** One way to break one field of one question of the showcase pack. */
const CORRUPTIONS: readonly ((q: Json, pack: Json) => void)[] = [
  (q) => {
    q.prompt = '';
  },
  (q) => {
    q.difficulty = 99;
  },
  (q) => {
    q.id = 7;
  },
  (q) => {
    delete q.explanation;
  },
  (q) => {
    q.type = 'unknownType';
  },
  (q) => {
    q.skillTag = '   ';
  },
  (q) => {
    q.extraField = true;
  },
  (_q, pack) => {
    pack.questions = [];
  },
  (_q, pack) => {
    pack.gradeBand = 'fifth';
  },
  (q) => {
    // Breaks multiple choice (index out of range) or leaves the question as is.
    if (q.type === 'multipleChoice') q.correctIndex = 40;
  },
];

function corruptedPackText(index: number, corruption: number): string {
  const pack = structuredClone(showcase) as unknown as Json;
  const questions = pack.questions as Json[];
  const target = questions[index % questions.length] as Json;
  const apply = CORRUPTIONS[corruption % CORRUPTIONS.length];
  apply?.(target, pack);
  return JSON.stringify(pack);
}

type Scenario =
  | { readonly kind: 'reject' }
  | { readonly kind: 'body'; readonly text: string; readonly status: number; readonly declaredLength: number | null };

const arbText = fc.oneof(
  fc.constant(JSON.stringify(showcase)),
  fc.tuple(fc.nat(100), fc.nat(100)).map(([i, c]) => corruptedPackText(i, c)),
  fc.string(),
  fc.json(),
  fc.constant(' '.repeat(MAX_PACK_BYTES + 1)),
);

const arbScenario: fc.Arbitrary<Scenario> = fc.oneof(
  { weight: 1, arbitrary: fc.constant<Scenario>({ kind: 'reject' }) },
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constant('body' as const),
      text: arbText,
      status: fc.constantFrom(200, 200, 200, 201, 404, 500, 503),
      declaredLength: fc.option(fc.constantFrom(0, 10, MAX_PACK_BYTES, MAX_PACK_BYTES + 1, 5_000_000), { nil: null }),
    }),
  },
);

/** The expected outcome, worked out without `loadPack`. */
function expectedOk(s: Scenario): boolean {
  if (s.kind === 'reject') return false;
  if (s.status < 200 || s.status > 299) return false;
  if (s.declaredLength !== null && s.declaredLength > MAX_PACK_BYTES) return false;
  if (s.text.length > MAX_PACK_BYTES) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(s.text);
  } catch {
    return false;
  }
  return validatePack(parsed).ok;
}

function fetchFor(s: Scenario): typeof fetch {
  return (async () => {
    if (s.kind === 'reject') throw new TypeError('failed to fetch');
    const headers: Record<string, string> = {};
    if (s.declaredLength !== null) headers['content-length'] = String(s.declaredLength);
    return new Response(s.text, { status: s.status, headers });
  }) as unknown as typeof fetch;
}

describe('pack loading properties', () => {
  // Feature: hollowmere-gameplay, Property 8: Only validated packs reach a session
  // **Validates: Requirements 1.2, 3.4, 3.5**
  it('loadPack is ok exactly when the body parsed and validatePack accepted it', async () => {
    await fc.assert(
      fc.asyncProperty(arbScenario, async (scenario) => {
        const result = await loadPack({ kind: 'remote', id: 'abc' }, fetchFor(scenario));
        expect(result.ok).toBe(expectedOk(scenario));
        if (result.ok) {
          // Whatever reaches a session is a pack the kit validator accepts.
          expect(validatePack(result.pack).ok).toBe(true);
          expect(result.packId).toBe('abc');
        } else {
          expect(result.messages.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 150 },
    );
  });

  // Feature: hollowmere-gameplay, Property 8: Only validated packs reach a session
  // **Validates: Requirements 1.2, 3.4, 3.5**
  it('resolvePackRequest gives remote only for ids that match the pattern, and a badId makes no fetch', async () => {
    const arbSearch = fc.oneof(
      fc.string(),
      fc.string().map((s) => `?pack=${encodeURIComponent(s)}`),
      fc.string().map((s) => `?pack=${s}`),
      fc.stringMatching(/^[A-Za-z0-9_-]{0,70}$/).map((s) => `?pack=${s}`),
    );
    await fc.assert(
      fc.asyncProperty(arbSearch, async (search) => {
        const request = resolvePackRequest(search);
        if (request.kind === 'remote') {
          expect(PACK_ID_PATTERN.test(request.id)).toBe(true);
        } else if (request.kind === 'badId') {
          expect(PACK_ID_PATTERN.test(request.raw)).toBe(false);
          const fetchFn = vi.fn() as unknown as typeof fetch;
          const result = await loadPack(request, fetchFn);
          expect(result).toMatchObject({ ok: false, reason: 'badId' });
          expect(fetchFn).not.toHaveBeenCalled();
        } else if (request.kind === 'bundled') {
          expect(isBundledName(request.name)).toBe(true);
          expect(new URLSearchParams(search).get('pack')).toBe(request.name);
        } else {
          expect(new URLSearchParams(search).has('pack')).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });
});
