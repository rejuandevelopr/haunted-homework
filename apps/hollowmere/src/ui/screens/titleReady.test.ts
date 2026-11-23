import { describe, expect, it } from 'vitest';
import { markTitleReady, TITLE_READY_MARK } from './titleReady';

describe('markTitleReady', () => {
  it('sets the hlk-title-ready mark once, however often it is called', () => {
    expect(TITLE_READY_MARK).toBe('hlk-title-ready');
    expect(performance.getEntriesByName(TITLE_READY_MARK)).toHaveLength(0);
    markTitleReady();
    markTitleReady();
    expect(performance.getEntriesByName(TITLE_READY_MARK)).toHaveLength(1);
  });
});
