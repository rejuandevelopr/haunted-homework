import { resolvePackRequest } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { hollowmereHref, lessonRequest } from './links';

describe('lessonRequest', () => {
  it('plays the science lesson when there is no ?pack', () => {
    expect(lessonRequest(resolvePackRequest(''))).toEqual({ kind: 'bundled', name: 'solar-system' });
  });

  it('keeps a bundled name, a saved id and a bad id as they are', () => {
    expect(lessonRequest(resolvePackRequest('?pack=ancient-egypt'))).toEqual({ kind: 'bundled', name: 'ancient-egypt' });
    expect(lessonRequest(resolvePackRequest('?pack=AbC123xyz0'))).toEqual({ kind: 'remote', id: 'AbC123xyz0' });
    expect(lessonRequest(resolvePackRequest('?pack=a%20b')).kind).toBe('badId');
  });
});

describe('hollowmereHref', () => {
  it('carries a saved pack id and a bundled name to Hollowmere', () => {
    expect(hollowmereHref({ kind: 'remote', id: 'AbC123xyz0' })).toBe('/?pack=AbC123xyz0');
    expect(hollowmereHref({ kind: 'bundled', name: 'solar-system' })).toBe('/?pack=solar-system');
    expect(hollowmereHref({ kind: 'showcase' })).toBe('/');
  });
});
