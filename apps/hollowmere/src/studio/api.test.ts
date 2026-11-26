import { parseGenerateInput, validatePack } from '@hlk/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import showcase from '@hlk/kit/content/showcase-fractions.json';
import { GENERATE_TIMEOUT_MS, SAVE_TIMEOUT_MS, requestGenerate, savePack } from './api';

const parsed = parseGenerateInput({
  topic: 'Fractions',
  gradeBand: '5-6',
  count: 12,
  source: { title: 'OpenStax Prealgebra', url: 'https://openstax.org/details/books/prealgebra-2e' },
});
if (!parsed.ok) throw new Error('bad test input');
const input = parsed.input;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const fetchReturning = (response: Response): typeof fetch => vi.fn(async () => response) as unknown as typeof fetch;
const apiError = (code: string, status: number, extra: object = {}, headers: Record<string, string> = {}): Response =>
  json({ error: { code, message: 'x', ...extra } }, status, headers);

afterEach(() => {
  vi.useRealTimers();
});

describe('requestGenerate', () => {
  it('posts the request as JSON to /generate and returns the checked pack', async () => {
    const fetchFn = fetchReturning(json({ pack: showcase, repaired: true }));
    const result = await requestGenerate(input, fetchFn, '/api');
    expect(result).toMatchObject({ ok: true, repaired: true });
    if (result.ok) expect(result.pack.questions.length).toBe(14);
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/generate');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual(input);
  });

  it('does not trust the answer: a pack that fails the kit validator is a generation failure', async () => {
    const broken = { ...showcase, questions: showcase.questions.slice(0, 3) };
    const result = await requestGenerate(input, fetchReturning(json({ pack: broken, repaired: false })), '/api');
    expect(result).toMatchObject({ ok: false, failure: { code: 'generation_failed' } });
    if (!result.ok) expect(result.failure.details.join(' ')).toContain('at least 8');
  });

  it('turns an answer with no pack into a failure', async () => {
    expect(await requestGenerate(input, fetchReturning(json({})), '/api')).toMatchObject({ ok: false });
    expect(await requestGenerate(input, fetchReturning(json([1, 2])), '/api')).toMatchObject({ ok: false });
  });

  it('maps the API error codes, and tells the teacher how long to wait', async () => {
    const limited = await requestGenerate(input, fetchReturning(apiError('rate_limited', 429, {}, { 'retry-after': '600' })), '/api');
    expect(limited).toMatchObject({ ok: false, failure: { code: 'rate_limited' } });
    if (!limited.ok) expect(limited.failure.message).toContain('about 10 minutes');
    expect(await requestGenerate(input, fetchReturning(apiError('daily_cap', 429)), '/api')).toMatchObject({ failure: { code: 'daily_cap' } });
    expect(await requestGenerate(input, fetchReturning(apiError('upstream_unavailable', 503)), '/api')).toMatchObject({
      failure: { code: 'upstream_unavailable' },
    });
    const bad = await requestGenerate(input, fetchReturning(apiError('bad_request', 400, { details: ['Topic is required.', 5] })), '/api');
    expect(bad).toMatchObject({ failure: { code: 'bad_request', details: ['Topic is required.'] } });
    const failed = await requestGenerate(input, fetchReturning(apiError('generation_failed', 422, { details: ['a', 'b'] })), '/api');
    expect(failed).toMatchObject({ failure: { code: 'generation_failed', details: ['a', 'b'] } });
  });

  it('falls back on the status when the code is missing or unknown', async () => {
    const cases: [number, string][] = [[429, 'rate_limited'], [422, 'generation_failed'], [415, 'bad_request'], [500, 'upstream_unavailable'], [404, 'upstream_unavailable']];
    for (const [status, code] of cases) {
      const result = await requestGenerate(input, fetchReturning(json({ error: { code: 'mystery' } }, status)), '/api');
      expect(result, String(status)).toMatchObject({ ok: false, failure: { code } });
    }
  });

  it('treats an answer that is not JSON (the page server where no API runs) as the spirits not answering', async () => {
    const result = await requestGenerate(input, fetchReturning(new Response('<html></html>', { status: 404 })), '/api');
    expect(result).toMatchObject({ ok: false, failure: { code: 'upstream_unavailable' } });
  });

  it('reports a network failure', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('failed to fetch');
    }) as unknown as typeof fetch;
    expect(await requestGenerate(input, fetchFn, '/api')).toMatchObject({ ok: false, failure: { code: 'network' } });
  });

  it('gives up after the timeout', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    ) as unknown as typeof fetch;
    const pending = requestGenerate(input, fetchFn, '/api');
    await vi.advanceTimersByTimeAsync(GENERATE_TIMEOUT_MS + 1);
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'timeout' } });
  });
});

describe('savePack', () => {
  const checkedShowcase = validatePack(showcase);
  if (!checkedShowcase.ok) throw new Error('showcase must be valid');
  const pack = checkedShowcase.pack;

  it('posts { pack } to /pack and gives back the id', async () => {
    const fetchFn = fetchReturning(json({ id: 'AbCdEfGhIj' }, 201));
    expect(await savePack(pack, fetchFn, '/api')).toEqual({ ok: true, id: 'AbCdEfGhIj' });
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/pack');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ pack });
  });

  it('never sends a lesson that fails the kit validator', async () => {
    const broken = { ...pack, questions: pack.questions.slice(0, 3) };
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const result = await savePack(broken, fetchFn, '/api');
    expect(result).toMatchObject({ ok: false, failure: { code: 'invalid_pack' } });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('only accepts an id in the shape the API makes, because the id goes into a link', async () => {
    for (const id of ['short', 'AbCdEfGhIjK', 'abcde-fghi', '../../x', 'javascript:1', 5, null, undefined]) {
      const result = await savePack(pack, fetchReturning(json({ id }, 201)), '/api');
      expect(result, String(id)).toMatchObject({ ok: false, failure: { code: 'upstream_unavailable' } });
    }
  });

  it('maps the API errors, with save words and the wait time', async () => {
    const limited = await savePack(pack, fetchReturning(apiError('rate_limited', 429, {}, { 'retry-after': '1800' })), '/api');
    expect(limited).toMatchObject({ ok: false, failure: { code: 'rate_limited' } });
    if (!limited.ok) expect(limited.failure.message).toContain('about 30 minutes');
    const invalid = await savePack(pack, fetchReturning(apiError('invalid_pack', 422, { details: ['a'] })), '/api');
    expect(invalid).toMatchObject({ failure: { code: 'invalid_pack', details: ['a'] } });
    const noCode = await savePack(pack, fetchReturning(json({}, 422)), '/api');
    expect(noCode).toMatchObject({ failure: { code: 'invalid_pack' } });
    const down = await savePack(pack, fetchReturning(apiError('upstream_unavailable', 503)), '/api');
    expect(down).toMatchObject({ failure: { code: 'upstream_unavailable' } });
    if (!down.ok) expect(down.failure.message).toContain('could not keep this lesson');
  });

  it('reports a network failure, an answer that is not JSON, and a timeout', async () => {
    const reject = vi.fn(async () => {
      throw new TypeError('failed to fetch');
    }) as unknown as typeof fetch;
    expect(await savePack(pack, reject, '/api')).toMatchObject({ failure: { code: 'network' } });
    expect(await savePack(pack, fetchReturning(new Response('<html>', { status: 404 })), '/api')).toMatchObject({
      failure: { code: 'upstream_unavailable' },
    });

    vi.useFakeTimers();
    const hang = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, rejectPromise) => {
          init?.signal?.addEventListener('abort', () => rejectPromise(new DOMException('aborted', 'AbortError')));
        }),
    ) as unknown as typeof fetch;
    const pending = savePack(pack, hang, '/api');
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS + 1);
    expect(await pending).toMatchObject({ failure: { code: 'timeout' } });
  });
});
