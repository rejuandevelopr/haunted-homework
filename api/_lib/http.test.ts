import { describe, expect, it } from 'vitest';
import { STATUS_BY_CODE, errorResponse, jsonResponse, readJsonBody } from './http';

function post(body: string, headers: Record<string, string> = { 'content-type': 'application/json' }): Request {
  return new Request('https://example.com/api/x', { method: 'POST', headers, body });
}

describe('errorResponse', () => {
  it('uses one shape and the default status of the code', async () => {
    const response = errorResponse('not_found', 'No lesson here.');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: 'not_found', message: 'No lesson here.' } });
  });

  it('maps every code to a status', () => {
    expect(STATUS_BY_CODE).toMatchObject({
      bad_request: 400,
      invalid_pack: 422,
      rate_limited: 429,
      daily_cap: 429,
      generation_failed: 422,
      upstream_unavailable: 503,
      not_found: 404,
    });
  });

  it('adds details, Retry-After (rounded up, at least 1) and a status override', async () => {
    const response = errorResponse('rate_limited', 'Slow down.', { details: ['a', 'b'], retryAfterSeconds: 12.2 });
    expect(response.headers.get('retry-after')).toBe('13');
    expect(((await response.json()) as { error: { details: string[] } }).error.details).toEqual(['a', 'b']);
    expect(errorResponse('rate_limited', 'x', { retryAfterSeconds: 0 }).headers.get('retry-after')).toBe('1');
    expect(errorResponse('bad_request', 'x', { status: 413 }).status).toBe(413);
  });

  it('leaves out empty details', async () => {
    const body = (await errorResponse('bad_request', 'x', { details: [] }).json()) as { error: object };
    expect(body.error).not.toHaveProperty('details');
  });
});

describe('response headers', () => {
  it('are JSON, not cached, and carry no CORS headers', () => {
    const response = jsonResponse(200, { ok: true });
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect([...response.headers.keys()].some((name) => name.startsWith('access-control-'))).toBe(false);
  });

  it('let a caller header replace a default', () => {
    expect(jsonResponse(200, {}, { 'cache-control': 'public, max-age=60' }).headers.get('cache-control')).toBe('public, max-age=60');
  });
});

describe('readJsonBody', () => {
  it('reads a JSON body', async () => {
    expect(await readJsonBody(post('{"a":1}'), 100)).toEqual({ ok: true, value: { a: 1 } });
    expect(await readJsonBody(post('[1]', { 'content-type': 'application/json; charset=utf-8' }), 100)).toEqual({ ok: true, value: [1] });
  });

  it('refuses other content types with 415, so a cross site form post cannot spend credit', async () => {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'application/jsonp']) {
      const result = await readJsonBody(post('{}', { 'content-type': type }), 100);
      expect(result.ok, type).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(415);
    }
    const missing = await readJsonBody(new Request('https://example.com/x', { method: 'POST', body: '{}' }), 100);
    expect(missing.ok).toBe(false);
  });

  it('refuses a body over the limit with 413, by header and by size', async () => {
    const byHeader = await readJsonBody(post('{}', { 'content-type': 'application/json', 'content-length': '5000' }), 100);
    const bySize = await readJsonBody(post(JSON.stringify({ text: 'x'.repeat(200) })), 100);
    for (const result of [byHeader, bySize]) {
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(413);
    }
  });

  it('counts bytes, not characters', async () => {
    const result = await readJsonBody(post(JSON.stringify({ t: 'é'.repeat(40) })), 60);
    expect(result.ok).toBe(false);
  });

  it('gives 400 for broken JSON and an empty body', async () => {
    for (const text of ['{nope', '']) {
      const result = await readJsonBody(post(text), 100);
      expect(result.ok, text).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(400);
    }
  });
});
