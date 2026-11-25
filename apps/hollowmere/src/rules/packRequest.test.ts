import { describe, expect, it } from 'vitest';
import { PACK_ID_PATTERN, resolvePackRequest } from './packRequest';

describe('resolvePackRequest', () => {
  it('returns the showcase when there is no pack parameter', () => {
    expect(resolvePackRequest('')).toEqual({ kind: 'showcase' });
    expect(resolvePackRequest('?seed=3')).toEqual({ kind: 'showcase' });
  });

  it('returns a bundled request for the name of a bundled pack, before it tries the id pattern', () => {
    expect(resolvePackRequest('?pack=solar-system')).toEqual({ kind: 'bundled', name: 'solar-system' });
    expect(resolvePackRequest('pack=ancient-egypt')).toEqual({ kind: 'bundled', name: 'ancient-egypt' });
    expect(resolvePackRequest('?pack=showcase-fractions&seed=3')).toEqual({ kind: 'bundled', name: 'showcase-fractions' });
  });

  it('treats names that only look like a bundled name as ids, and never matches inherited object keys', () => {
    expect(resolvePackRequest('?pack=Solar-System')).toEqual({ kind: 'remote', id: 'Solar-System' });
    expect(resolvePackRequest('?pack=solar-system2')).toEqual({ kind: 'remote', id: 'solar-system2' });
    expect(resolvePackRequest('?pack=constructor')).toEqual({ kind: 'remote', id: 'constructor' });
    expect(resolvePackRequest('?pack=__proto__')).toEqual({ kind: 'remote', id: '__proto__' });
  });

  it('returns a remote request for a valid id, with or without the question mark', () => {
    expect(resolvePackRequest('?pack=abc_DEF-123')).toEqual({ kind: 'remote', id: 'abc_DEF-123' });
    expect(resolvePackRequest('pack=x')).toEqual({ kind: 'remote', id: 'x' });
  });

  it('returns badId for ids that break the pattern', () => {
    expect(resolvePackRequest('?pack=bad!id')).toEqual({ kind: 'badId', raw: 'bad!id' });
    expect(resolvePackRequest('?pack=')).toEqual({ kind: 'badId', raw: '' });
    expect(resolvePackRequest('?pack=a%2Fb')).toEqual({ kind: 'badId', raw: 'a/b' });
    expect(resolvePackRequest(`?pack=${'a'.repeat(65)}`).kind).toBe('badId');
    expect(resolvePackRequest(`?pack=${'a'.repeat(64)}`).kind).toBe('remote');
  });

  it('uses a pattern that matches 1 to 64 safe characters', () => {
    expect(PACK_ID_PATTERN.test('abc')).toBe(true);
    expect(PACK_ID_PATTERN.test('a\n')).toBe(false);
  });
});
