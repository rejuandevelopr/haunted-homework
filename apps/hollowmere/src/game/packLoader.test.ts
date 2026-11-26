import { afterEach, describe, expect, it, vi } from 'vitest';
import showcase from '@hlk/kit/content/showcase-fractions.json';
import { resolvePackRequest } from '../rules/packRequest';
import { loadPack, MAX_PACK_BYTES, PACK_TIMEOUT_MS } from './packLoader';

const remote = { kind: 'remote', id: 'abc123' } as const;

function fetchReturning(response: Response): typeof fetch {
  return vi.fn(async () => response) as unknown as typeof fetch;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('loadPack', () => {
  it('loads the bundled showcase pack without a request', async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const result = await loadPack({ kind: 'showcase' }, fetchFn);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.packId).toBeNull();
      expect(result.pack.title).toBe('Fractions');
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('loads every bundled pack by name without a request, and validates each one', async () => {
    const titles = { 'showcase-fractions': 'Fractions', 'solar-system': 'The Solar System', 'ancient-egypt': 'Ancient Egypt' } as const;
    for (const [name, title] of Object.entries(titles)) {
      const fetchFn = vi.fn() as unknown as typeof fetch;
      const result = await loadPack(resolvePackRequest(`?pack=${name}`), fetchFn);
      expect(result.ok, name).toBe(true);
      if (result.ok) {
        expect(result.packId).toBeNull();
        expect(result.pack.title).toBe(title);
      }
      expect(fetchFn).not.toHaveBeenCalled();
    }
  });

  it('loads a valid remote pack and asks the API for the encoded id', async () => {
    const fetchFn = fetchReturning(new Response(JSON.stringify(showcase), { status: 200 }));
    const result = await loadPack(remote, fetchFn);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.packId).toBe('abc123');
    const mock = fetchFn as unknown as ReturnType<typeof vi.fn>;
    expect(String(mock.mock.calls[0]?.[0])).toBe('/api/pack/abc123');
  });

  it('fails with badId and makes no request for a bad id', async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const result = await loadPack(resolvePackRequest('?pack=bad!id'), fetchFn);
    expect(result).toMatchObject({ ok: false, reason: 'badId' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fails with network when fetch rejects', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('failed to fetch');
    }) as unknown as typeof fetch;
    const result = await loadPack(remote, fetchFn);
    expect(result).toMatchObject({ ok: false, reason: 'network' });
  });

  it('fails with network on a server error status', async () => {
    const result = await loadPack(remote, fetchReturning(new Response('boom', { status: 500 })));
    expect(result).toMatchObject({ ok: false, reason: 'network' });
  });

  it('fails with network after the 8 second timeout', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    ) as unknown as typeof fetch;
    const pending = loadPack(remote, fetchFn);
    await vi.advanceTimersByTimeAsync(PACK_TIMEOUT_MS + 1);
    expect(await pending).toMatchObject({ ok: false, reason: 'network' });
  });

  it('fails with notFound on a 404', async () => {
    const result = await loadPack(remote, fetchReturning(new Response('no', { status: 404 })));
    expect(result).toMatchObject({ ok: false, reason: 'notFound' });
  });

  it('fails with tooLarge when content-length is over the cap', async () => {
    const response = new Response('{}', {
      status: 200,
      headers: { 'content-length': String(MAX_PACK_BYTES + 1) },
    });
    const result = await loadPack(remote, fetchReturning(response));
    expect(result).toMatchObject({ ok: false, reason: 'tooLarge' });
  });

  it('fails with tooLarge when the text is over the cap', async () => {
    const result = await loadPack(remote, fetchReturning(new Response(' '.repeat(MAX_PACK_BYTES + 1))));
    expect(result).toMatchObject({ ok: false, reason: 'tooLarge' });
  });

  it('fails with notJson when the body is not JSON', async () => {
    const result = await loadPack(remote, fetchReturning(new Response('<html>oops</html>')));
    expect(result).toMatchObject({ ok: false, reason: 'notJson' });
  });

  it('fails with invalid and readable messages when validatePack rejects the pack', async () => {
    const broken = { ...showcase, questions: showcase.questions.slice(0, 3) };
    const result = await loadPack(remote, fetchReturning(new Response(JSON.stringify(broken))));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('invalid');
      expect(result.messages.length).toBeGreaterThan(0);
      expect(result.messages.join(' ')).toContain('at least 8');
    }
  });
});
