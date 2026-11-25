import { describe, expect, it } from 'vitest';
import { FAILURE_CODES, failureFor, isFailureCode } from './failures';

describe('failureFor', () => {
  it('gives every code a short, kind sentence with no technical words', () => {
    for (const code of FAILURE_CODES) {
      const { message } = failureFor(code);
      expect(message.length, code).toBeGreaterThan(20);
      expect(message, code).not.toMatch(/json|http|api|\b[45]\d\d\b|validat|schema|fetch|error/i);
    }
  });

  it('keeps the details apart from the sentence', () => {
    const failure = failureFor('generation_failed', { details: ['questions[2]: two options are equal'] });
    expect(failure.details).toEqual(['questions[2]: two options are equal']);
    expect(failure.message).not.toContain('questions[2]');
  });

  it('rounds the wait up to whole minutes', () => {
    expect(failureFor('rate_limited', { retryAfterSeconds: 600 }).message).toContain('about 10 minutes');
    expect(failureFor('rate_limited', { retryAfterSeconds: 61 }).message).toContain('about 2 minutes');
    expect(failureFor('rate_limited', { retryAfterSeconds: 5 }).message).toContain('about a minute');
    expect(failureFor('rate_limited').message).toContain('a little while');
    expect(failureFor('rate_limited', { retryAfterSeconds: Number.NaN }).message).toContain('a little while');
  });
});

describe('isFailureCode', () => {
  it('knows the codes the Studio has messages for', () => {
    for (const code of FAILURE_CODES) expect(isFailureCode(code)).toBe(true);
    for (const other of ['not_found', '', 5, null, undefined]) expect(isFailureCode(other)).toBe(false);
  });
});

describe('failureFor when saving', () => {
  it('uses words that fit a save, not a new lesson', () => {
    expect(failureFor('rate_limited', { action: 'save', retryAfterSeconds: 600 }).message).toBe(
      'That is a lot of saves this hour. Please try again in about 10 minutes.',
    );
    expect(failureFor('upstream_unavailable', { action: 'save' }).message).toContain('could not keep this lesson');
    expect(failureFor('invalid_pack').message).toContain('fairness check');
  });

  it('keeps the generate words by default', () => {
    expect(failureFor('rate_limited', { retryAfterSeconds: 600 }).message).toContain('five lessons this hour');
    expect(failureFor('upstream_unavailable').message).toContain('not answering');
  });
});
