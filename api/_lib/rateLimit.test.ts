import { describe, expect, it } from 'vitest';
import { clientHash } from './clientKey';
import { FakeDb } from './fakeDb';
import {
  GENERATE_PER_HOUR,
  SAVE_PER_HOUR,
  checkGenerate,
  checkSave,
  dayWindow,
  hourWindow,
  purgeExpired,
} from './rateLimit';

const NOW = new Date('2026-11-26T10:15:30Z');
const LATER_HOUR = new Date('2026-11-26T11:00:01Z');
const CLIENT = 'a'.repeat(32);

describe('windows', () => {
  it('label the hour and the day in UTC and say how long is left', () => {
    const hour = hourWindow(NOW);
    expect(hour.label).toBe('2026112610');
    expect(hour.retryAfterSeconds).toBe(44 * 60 + 30);
    expect(hour.expiresAt.toISOString()).toBe('2026-11-26T12:00:00.000Z');
    const day = dayWindow(NOW);
    expect(day.label).toBe('2026-11-26');
    expect(day.expiresAt.toISOString()).toBe('2026-11-27T01:00:00.000Z');
  });

  it('never gives a retry time under 1 second', () => {
    expect(hourWindow(new Date('2026-11-26T10:59:59.999Z')).retryAfterSeconds).toBe(1);
  });
});

describe('checkGenerate', () => {
  it('allows 5 calls an hour and refuses the 6th', async () => {
    const db = new FakeDb();
    for (let call = 1; call <= GENERATE_PER_HOUR; call += 1) {
      expect(await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 }), `call ${call}`).toEqual({ allowed: true });
    }
    const sixth = await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 });
    expect(sixth).toEqual({ allowed: false, scope: 'client', retryAfterSeconds: 44 * 60 + 30 });
  });

  it('counts each client on its own and starts again in the next hour', async () => {
    const db = new FakeDb();
    for (let i = 0; i < 6; i += 1) await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 });
    expect((await checkGenerate(db, { clientHash: 'b'.repeat(32), now: NOW, dailyCap: 100 })).allowed).toBe(true);
    expect((await checkGenerate(db, { clientHash: CLIENT, now: LATER_HOUR, dailyCap: 100 })).allowed).toBe(true);
  });

  it('stops everyone when the daily cap is used up', async () => {
    const db = new FakeDb();
    expect((await checkGenerate(db, { clientHash: 'a'.repeat(32), now: NOW, dailyCap: 3 })).allowed).toBe(true);
    expect((await checkGenerate(db, { clientHash: 'b'.repeat(32), now: NOW, dailyCap: 3 })).allowed).toBe(true);
    expect((await checkGenerate(db, { clientHash: 'c'.repeat(32), now: NOW, dailyCap: 3 })).allowed).toBe(true);
    const fourth = await checkGenerate(db, { clientHash: 'd'.repeat(32), now: NOW, dailyCap: 3 });
    expect(fourth).toMatchObject({ allowed: false, scope: 'day' });
    expect(fourth.allowed ? 0 : fourth.retryAfterSeconds).toBe(13 * 3600 + 44 * 60 + 30);
  });

  it('starts a new daily count on the next UTC day', async () => {
    const db = new FakeDb();
    await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 1 });
    expect((await checkGenerate(db, { clientHash: 'b'.repeat(32), now: NOW, dailyCap: 1 })).allowed).toBe(false);
    expect((await checkGenerate(db, { clientHash: 'b'.repeat(32), now: new Date('2026-11-27T00:00:01Z'), dailyCap: 1 })).allowed).toBe(true);
  });

  it('a cap of 0 refuses everything and runs no query', async () => {
    const db = new FakeDb();
    expect(await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 0 })).toMatchObject({ allowed: false, scope: 'day' });
    expect(db.calls).toHaveLength(0);
  });

  it('fails closed: a database error is thrown, never turned into "allowed"', async () => {
    const db = new FakeDb();
    db.failWith = new Error('connection refused');
    await expect(checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 })).rejects.toThrow('connection refused');
  });

  it('refuses an answer that is not a count', async () => {
    const db = { query: async () => [] };
    await expect(checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 })).rejects.toThrow();
  });

  it('puts only the hash in the database, never the address', async () => {
    const ip = '203.0.113.7';
    const db = new FakeDb();
    await checkGenerate(db, { clientHash: await clientHash(ip, 'salt'), now: NOW, dailyCap: 100 });
    await checkSave(db, { clientHash: await clientHash(ip, 'salt'), now: NOW });
    expect(JSON.stringify(db.calls)).not.toContain(ip);
    expect([...db.counters.keys()].every((key) => /^(gen|save):[0-9a-f]{32}:\d{10}$|^day:\d{4}-\d{2}-\d{2}$/.test(key))).toBe(true);
  });

  it('sets the expiry once, one hour after the window ends', async () => {
    const db = new FakeDb();
    await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 });
    expect(db.counters.get(`gen:${CLIENT}:2026112610`)?.expiresAt).toBe('2026-11-26T12:00:00.000Z');
  });
});

describe('checkSave', () => {
  it('allows 20 saves an hour and refuses the 21st', async () => {
    const db = new FakeDb();
    for (let call = 1; call <= SAVE_PER_HOUR; call += 1) {
      expect((await checkSave(db, { clientHash: CLIENT, now: NOW })).allowed, `call ${call}`).toBe(true);
    }
    expect(await checkSave(db, { clientHash: CLIENT, now: NOW })).toMatchObject({ allowed: false, scope: 'client' });
  });

  it('keeps saves and generations in separate counters', async () => {
    const db = new FakeDb();
    for (let i = 0; i < GENERATE_PER_HOUR + 1; i += 1) await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 });
    expect((await checkSave(db, { clientHash: CLIENT, now: NOW })).allowed).toBe(true);
  });

  it('fails closed on a database error', async () => {
    const db = new FakeDb();
    db.failWith = new Error('down');
    await expect(checkSave(db, { clientHash: CLIENT, now: NOW })).rejects.toThrow('down');
  });
});

describe('purgeExpired', () => {
  it('deletes only counters that have expired', async () => {
    const db = new FakeDb();
    await checkGenerate(db, { clientHash: CLIENT, now: NOW, dailyCap: 100 });
    expect(db.counters.size).toBe(2);
    await purgeExpired(db, new Date('2026-11-26T12:30:00Z'));
    expect([...db.counters.keys()]).toEqual(['day:2026-11-26']);
    await purgeExpired(db, new Date('2026-11-27T02:00:00Z'));
    expect(db.counters.size).toBe(0);
  });
});
