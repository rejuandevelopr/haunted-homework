import { describe, expect, it } from 'vitest';
import { resolvePackRequest } from './packRequest';
import { lessonHref, STUDIO_PATH } from './lessonLinks';

describe('lessonHref', () => {
  it('adds the pack parameter', () => {
    expect(lessonHref('https://hw.example.com/', 'solar-system')).toBe('https://hw.example.com/?pack=solar-system');
  });

  it('replaces an existing pack parameter and keeps the other ones', () => {
    expect(lessonHref('https://hw.example.com/?pack=AbCdEfGhIj&seed=5', 'ancient-egypt')).toBe(
      'https://hw.example.com/?pack=ancient-egypt&seed=5',
    );
  });

  it('gives an address that resolves back to the same bundled pack', () => {
    for (const name of ['showcase-fractions', 'solar-system', 'ancient-egypt'] as const) {
      const href = lessonHref('http://localhost:5173/?x=1', name);
      expect(resolvePackRequest(new URL(href).search)).toEqual({ kind: 'bundled', name });
    }
  });

  it('points the studio link at the studio page of this app', () => {
    expect(STUDIO_PATH).toBe('/studio/');
  });
});
