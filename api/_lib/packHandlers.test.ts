import { validatePack } from '@hlk/kit';
import { describe, expect, it, vi } from 'vitest';
import fractionsPack from '../../kit/test/fixtures/fractions-grade5.json';
import { FakeDb } from './fakeDb';
import { MAX_PACK_BODY_BYTES, PACK_ID_PATTERN, createLoadHandler, createSaveHandler, generatePackId } from './packHandlers';

const NOW = new Date('2026-11-26T10:15:30Z');
const IP = '203.0.113.7';

function saveRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://example.com/api/pack', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': IP, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const loadRequest = (id: string): Request => new Request(`https://example.com/api/pack/${id}`);

function setup(newId?: () => string) {
  const db = new FakeDb();
  const save = createSaveHandler({ db, now: () => NOW, ipHashSalt: 'salt', ...(newId ? { newId } : {}) });
  const load = createLoadHandler({ db });
  return { db, save, load };
}

describe('generatePackId', () => {
  it('makes 10 letters and digits', () => {
    for (let i = 0; i < 200; i += 1) expect(generatePackId()).toMatch(PACK_ID_PATTERN);
  });

  it('never contains a hyphen or underscore, so it cannot equal a bundled pack name', () => {
    for (let i = 0; i < 200; i += 1) expect(generatePackId()).not.toMatch(/[-_]/);
  });

  it('skips random bytes of 248 and above, so no character is more likely than another', () => {
    const bytes = [255, 250, 248, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    expect(generatePackId((buffer) => (buffer.set(bytes), buffer))).toBe('ABCDEFGHIJ');
  });

  it('asks for more random bytes when the first batch is not enough', () => {
    let calls = 0;
    const id = generatePackId((buffer) => {
      calls += 1;
      buffer.fill(calls === 1 ? 255 : 61);
      return buffer;
    });
    expect(id).toBe('9999999999');
    expect(calls).toBe(2);
  });
});

describe('POST /api/pack and GET /api/pack/:id', () => {
  it('saves a valid pack and loads the same pack back by its id', async () => {
    const { db, save, load } = setup();
    const res = await save(saveRequest({ pack: fractionsPack }));
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect(id).toMatch(PACK_ID_PATTERN);
    expect(db.packs.size).toBe(1);

    const loaded = await load(loadRequest(id));
    expect(loaded.status).toBe(200);
    const pack = (await loaded.json()) as { id: string };
    expect(pack.id).toBe(id);
    expect(validatePack(pack).ok).toBe(true);
    expect(pack).toEqual({ ...fractionsPack, id });
  });

  it('gives the load response cache headers and lets any site read it', async () => {
    const { save, load } = setup();
    const { id } = (await (await save(saveRequest({ pack: fractionsPack }))).json()) as { id: string };
    const res = await load(loadRequest(id));
    expect(res.headers.get('cache-control')).toBe('public, max-age=300, s-maxage=86400');
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('gives the save response no CORS headers', async () => {
    const res = await setup().save(saveRequest({ pack: fractionsPack }));
    expect([...res.headers.keys()].some((name) => name.startsWith('access-control-'))).toBe(false);
  });

  it('ignores the id the caller sent and picks its own', async () => {
    const { db, save } = setup();
    const res = await save(saveRequest({ pack: { ...fractionsPack, id: 'showcase-fractions' } }));
    const { id } = (await res.json()) as { id: string };
    expect(id).not.toBe('showcase-fractions');
    expect(db.packs.has('showcase-fractions')).toBe(false);
  });

  it('does not store a pack that fails validation, and does not use a save slot', async () => {
    const { db, save } = setup();
    const broken = { ...fractionsPack, questions: fractionsPack.questions.slice(0, 3) };
    const res = await save(saveRequest({ pack: broken }));
    expect(res.status).toBe(422);
    const { error } = (await res.json()) as { error: { code: string; details: string[] } };
    expect(error.code).toBe('invalid_pack');
    expect(error.details.join(' ')).toContain('at least 8');
    expect(db.packs.size).toBe(0);
    expect(db.calls).toHaveLength(0);
  });

  it('does not store a pack with a source link that is not https', async () => {
    for (const url of ['http://example.org/a', 'javascript:alert(1)', 'data:text/html,hi', 'https://user:pw@example.org/a']) {
      const { db, save } = setup();
      const pack = { ...fractionsPack, sources: [{ title: 'Bad link', url, license: 'CC BY' }] };
      const res = await save(saveRequest({ pack }));
      expect(res.status, url).toBe(422);
      expect(db.packs.size, url).toBe(0);
    }
  });

  it('refuses a request that is not { pack: {...} }', async () => {
    const { db, save } = setup();
    for (const body of [{}, { pack: null }, { pack: [1] }, { pack: 'x' }, [], 'null', '{nope']) {
      const res = await save(saveRequest(body));
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(db.calls).toHaveLength(0);
  });

  it('refuses a body that is not JSON content, or is over 200 KB', async () => {
    const { db, save } = setup();
    expect((await save(saveRequest({ pack: fractionsPack }, { 'content-type': 'text/plain' }))).status).toBe(415);
    const big = JSON.stringify({ pack: { filler: 'a'.repeat(MAX_PACK_BODY_BYTES) } });
    expect((await save(saveRequest(big))).status).toBe(413);
    expect(db.calls).toHaveLength(0);
  });

  it('allows 20 saves an hour and refuses the 21st', async () => {
    const { save } = setup();
    for (let i = 0; i < 20; i += 1) expect((await save(saveRequest({ pack: fractionsPack }))).status, `save ${i + 1}`).toBe(201);
    const res = await save(saveRequest({ pack: fractionsPack }));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe(String(44 * 60 + 30));
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('rate_limited');
  });

  it('never stores the raw IP address', async () => {
    const { db, save } = setup();
    await save(saveRequest({ pack: fractionsPack }));
    expect(JSON.stringify(db.calls)).not.toContain(IP);
  });

  it('tries a second id when the first is taken, and gives up after two clashes', async () => {
    const ids = ['AAAAAAAAAA', 'BBBBBBBBBB'];
    const { db, save } = setup(() => ids.shift() ?? 'ZZZZZZZZZZ');
    db.packs.set('AAAAAAAAAA', { taken: true });
    const res = await save(saveRequest({ pack: fractionsPack }));
    expect(res.status).toBe(201);
    expect(((await res.json()) as { id: string }).id).toBe('BBBBBBBBBB');
    expect(db.packs.get('AAAAAAAAAA')).toEqual({ taken: true });

    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const clash = setup(() => 'AAAAAAAAAA');
    clash.db.packs.set('AAAAAAAAAA', { taken: true });
    expect((await clash.save(saveRequest({ pack: fractionsPack }))).status).toBe(503);
    spy.mockRestore();
  });

  it('answers 503 when the database is down, on save and on load', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { db, save, load } = setup();
    db.failWith = new Error('connection refused');
    expect((await save(saveRequest({ pack: fractionsPack }))).status).toBe(503);
    expect((await load(loadRequest('AbCdEfGhIj'))).status).toBe(503);
    expect(db.packs.size).toBe(0);
    spy.mockRestore();
  });
});

describe('GET /api/pack/:id with a bad or unknown id', () => {
  it('gives 404 and makes no database query for an id that is not 10 letters or digits', async () => {
    const { db, load } = setup();
    const bad = ['', 'short', 'AbCdEfGhIjK', 'abcde-fghi', 'showcase-fractions', 'solar-system', '%2e%2e%2f', `${encodeURIComponent("x'; DROP TABLE packs;--")}`, 'AbCdEfGh%00', '%E0%A4%A'];
    for (const id of bad) {
      const res = await load(loadRequest(id));
      expect(res.status, id).toBe(404);
    }
    expect(db.calls).toHaveLength(0);
  });

  it('gives 404 for a well formed id that is not stored', async () => {
    const { db, load } = setup();
    const res = await load(loadRequest('AbCdEfGhIj'));
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('not_found');
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.params).toEqual(['AbCdEfGhIj']);
  });

  it('ignores a trailing slash', async () => {
    const { save, load } = setup();
    const { id } = (await (await save(saveRequest({ pack: fractionsPack }))).json()) as { id: string };
    expect((await load(loadRequest(`${id}/`))).status).toBe(200);
  });
});
