import { describe, expect, it } from 'vitest';
import { parseScreenParam } from './devTools';

describe('parseScreenParam', () => {
  it('accepts title and play', () => {
    expect(parseScreenParam('title')).toBe('title');
    expect(parseScreenParam('play')).toBe('play');
  });

  it('ignores a missing or unknown value', () => {
    expect(parseScreenParam(null)).toBeNull();
    expect(parseScreenParam('')).toBeNull();
    expect(parseScreenParam('results')).toBeNull();
    expect(parseScreenParam('Title')).toBeNull();
  });
});
