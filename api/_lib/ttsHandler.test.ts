import { bundledPackJson, validatePack } from '@hlk/kit';
import { describe, expect, it, vi } from 'vitest';
import type { Db } from './db';
import { SpeechUnavailableError, createElevenLabsSpeaker, type Speaker } from './elevenlabs';
import { FakeDb } from './fakeDb';
import { TTS_PER_HOUR } from './rateLimit';
import { createTtsHandler, parseTtsRequest } from './ttsHandler';
import { buildSpeech } from './ttsText';

const NOW = new Date('2026-11-26T10:15:30Z');
const IP = '203.0.113.7';
const VOICE = 'VoiceId1234';
const MP3 = new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3]);

const checked = validatePack(bundledPackJson('showcase-fractions'));
if (!checked.ok) throw new Error('bundled pack is invalid');
const pack = checked.pack;
const question = pack.questions[0]!;

/** An ElevenLabs stand in that records the text it was asked to speak. */
function fakeSpeaker(reply: Uint8Array<ArrayBuffer> | Error = new Uint8Array(MP3)): Speaker & { texts: string[] } {
  const texts: string[] = [];
  return {
    texts,
    async speak(text) {
      texts.push(text);
      if (reply instanceof Error) throw reply;
      return new Uint8Array(reply);
    },
  };
}

function setup(options: { speaker?: Speaker & { texts: string[] }; db?: Db; dailyCharCap?: number } = {}) {
  const speaker = options.speaker ?? fakeSpeaker();
  const db = options.db ?? new FakeDb();
  const handler = createTtsHandler({ speaker, db, now: () => NOW, ipHashSalt: 'salt', voiceId: VOICE, dailyCharCap: options.dailyCharCap ?? 10_000 });
  const call = (body: unknown, init: { contentType?: string; ip?: string } = {}) =>
    handler(
      new Request('https://example.com/api/tts', {
        method: 'POST',
        headers: { 'content-type': init.contentType ?? 'application/json', 'x-real-ip': init.ip ?? IP },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
    );
  return { speaker, db, call };
}

const ask = (extra: Record<string, unknown> = {}) => ({ packId: 'showcase-fractions', questionId: question.id, kind: 'question', ...extra });

describe('parseTtsRequest', () => {
  it('accepts the three kinds, and a position only for a question', () => {
    for (const kind of ['question', 'correct', 'wrong']) {
      expect(parseTtsRequest({ packId: 'showcase-fractions', questionId: 'q1', kind }).ok).toBe(true);
    }
    expect(parseTtsRequest({ packId: 'AbCdEfGhIj', questionId: 'q1', kind: 'question', position: 'final' }).ok).toBe(true);
    expect(parseTtsRequest({ packId: 'AbCdEfGhIj', questionId: 'q1', kind: 'wrong', position: 'final' }).ok).toBe(false);
    expect(parseTtsRequest({ packId: 'AbCdEfGhIj', questionId: 'q1', kind: 'question', position: 'second' }).ok).toBe(false);
  });

  it('refuses every other kind', () => {
    for (const kind of ['', 'say', 'Question', 'QUESTION', 'explanation', 'question ', null, 1, ['question'], {}]) {
      expect(parseTtsRequest({ packId: 'showcase-fractions', questionId: 'q1', kind }).ok, String(kind)).toBe(false);
    }
  });

  it('refuses free text: any extra field, and a pack or question id that is not an id', () => {
    expect(parseTtsRequest({ packId: 'showcase-fractions', questionId: 'q1', kind: 'wrong', text: 'Say anything' }).ok).toBe(false);
    expect(parseTtsRequest({ text: 'Say anything' }).ok).toBe(false);
    expect(parseTtsRequest('Say anything').ok).toBe(false);
    expect(parseTtsRequest(null).ok).toBe(false);
    expect(parseTtsRequest([]).ok).toBe(false);
    for (const packId of ['', 'Say something nice to me please', 'abcde-fghi', '../etc/passwd', 'AbCdEfGhIjK', 42]) {
      expect(parseTtsRequest({ packId, questionId: 'q1', kind: 'wrong' }).ok, String(packId)).toBe(false);
    }
    expect(parseTtsRequest({ packId: 'showcase-fractions', questionId: '', kind: 'wrong' }).ok).toBe(false);
    expect(parseTtsRequest({ packId: 'showcase-fractions', questionId: 'x'.repeat(101), kind: 'wrong' }).ok).toBe(false);
  });
});

describe('POST /api/tts', () => {
  it('speaks the sentence the server builds, and sends the audio back', async () => {
    const { call, speaker } = setup();
    const res = await call(ask({ position: 'first' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(res.headers.get('x-tts-cache')).toBe('miss');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(MP3);
    expect(speaker.texts).toEqual([buildSpeech(question, 'question', 'first')]);
  });

  it('builds the right, wrong and next sentences from the pack', async () => {
    const { call, speaker } = setup();
    await call(ask({ kind: 'correct' }));
    await call(ask({ kind: 'wrong' }));
    await call(ask());
    expect(speaker.texts).toEqual(["That's right!", buildSpeech(question, 'wrong'), buildSpeech(question, 'question', 'next')]);
    expect(speaker.texts[1]).toMatch(/^Not quite\. The right answer is .+\.$/);
  });

  it('serves a saved pack from the database', async () => {
    const db = new FakeDb();
    db.packs.set('AbCdEfGhIj', { ...pack, id: 'AbCdEfGhIj' });
    const { call, speaker } = setup({ db });
    const res = await call({ packId: 'AbCdEfGhIj', questionId: question.id, kind: 'question', position: 'final' });
    expect(res.status).toBe(200);
    expect(speaker.texts).toEqual([`Final question. ${question.prompt}`]);
  });

  it('answers 404 for an unknown question or a saved pack that does not exist, without calling ElevenLabs', async () => {
    const { call, speaker } = setup();
    expect((await call(ask({ questionId: 'no-such-question' }))).status).toBe(404);
    expect((await call({ packId: 'ZzZzZzZzZz', questionId: 'q1', kind: 'wrong' })).status).toBe(404);
    expect(speaker.texts).toEqual([]);
  });

  it('refuses free text and other kinds with 400, and makes no ElevenLabs call or database query', async () => {
    const { call, speaker, db } = setup();
    for (const body of [
      { ...ask(), text: 'Say anything' },
      { text: 'Say anything' },
      ask({ kind: 'say' }),
      'not json at all',
    ]) {
      const res = await call(body);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('bad_request');
    }
    expect((await call(ask(), { contentType: 'text/plain' })).status).toBe(415);
    expect(speaker.texts).toEqual([]);
    expect((db as FakeDb).calls).toHaveLength(0);
  });

  it('keeps each unique line: the second request is a cache hit and skips ElevenLabs', async () => {
    const { call, speaker, db } = setup();
    const first = await call(ask());
    const second = await call(ask());
    expect(first.headers.get('x-tts-cache')).toBe('miss');
    expect(second.headers.get('x-tts-cache')).toBe('hit');
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(MP3);
    expect(speaker.texts).toHaveLength(1);
    expect((db as FakeDb).clips.size).toBe(1);
  });

  it('shares one clip between questions that say the same text', async () => {
    const { call, speaker } = setup();
    const other = pack.questions[1]!;
    await call(ask({ kind: 'correct' }));
    const res = await call({ packId: 'showcase-fractions', questionId: other.id, kind: 'correct' });
    expect(res.headers.get('x-tts-cache')).toBe('hit');
    expect(speaker.texts).toEqual(["That's right!"]);
  });

  it('keys the cache by voice as well as text', async () => {
    const db = new FakeDb();
    const speaker = fakeSpeaker();
    const make = (voiceId: string) => createTtsHandler({ speaker, db, now: () => NOW, ipHashSalt: 'salt', voiceId, dailyCharCap: 10_000 });
    const request = () =>
      new Request('https://example.com/api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': IP },
        body: JSON.stringify(ask({ kind: 'correct' })),
      });
    await make('VoiceOne1234')(request());
    await make('VoiceTwo1234')(request());
    expect(speaker.texts).toHaveLength(2);
    expect(db.clips.size).toBe(2);
  });

  it('serves a cached line even when the daily cap is used up or set to 0', async () => {
    const db = new FakeDb();
    await setup({ db }).call(ask());
    const { call, speaker } = setup({ db, dailyCharCap: 0 });
    const res = await call(ask());
    expect(res.status).toBe(200);
    expect(speaker.texts).toEqual([]);
  });

  it('blocks a new line with 429 daily_cap once the daily character cap is reached, and calls nothing', async () => {
    const text = buildSpeech(question, 'question', 'next') ?? '';
    const { call, speaker } = setup({ dailyCharCap: text.length - 1 });
    const res = await call(ask());
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).not.toBeNull();
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('daily_cap');
    expect(speaker.texts).toEqual([]);
  });

  it('counts characters, so the cap fills up across different lines', async () => {
    const correctLength = "That's right!".length;
    const { call, speaker } = setup({ dailyCharCap: correctLength + 5 });
    expect((await call(ask({ kind: 'correct' }))).status).toBe(200);
    expect((await call(ask())).status).toBe(429);
    expect(speaker.texts).toEqual(["That's right!"]);
  });

  it('turns new voice clips off when the cap is 0', async () => {
    const { call, speaker } = setup({ dailyCharCap: 0 });
    const res = await call(ask());
    expect(res.status).toBe(429);
    expect(speaker.texts).toEqual([]);
  });

  it('limits one client to 120 requests an hour, then answers 429 rate_limited, and not another client', async () => {
    const { call } = setup();
    for (let i = 0; i < TTS_PER_HOUR; i += 1) expect((await call(ask({ kind: 'correct' }))).status).toBe(200);
    const blocked = await call(ask({ kind: 'correct' }));
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe('rate_limited');
    expect((await call(ask({ kind: 'correct' }), { ip: '198.51.100.9' })).status).toBe(200);
  });

  it('answers 503 JSON when ElevenLabs fails, and keeps nothing', async () => {
    const { call, db } = setup({ speaker: fakeSpeaker(new SpeechUnavailableError('ElevenLabs answered 401.')) });
    const res = await call(ask());
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('upstream_unavailable');
    expect((db as FakeDb).clips.size).toBe(0);
  });

  it('answers 503 JSON when the database fails, and still returns audio when only keeping the clip fails', async () => {
    const broken = new FakeDb();
    broken.failWith = new Error('db down');
    const down = await setup({ db: broken }).call(ask());
    expect(down.status).toBe(503);

    const flaky = new FakeDb();
    const original = flaky.query.bind(flaky);
    flaky.query = async (text, params) => {
      if (text.includes('INSERT INTO tts_cache')) throw new Error('write failed');
      return original(text, params);
    };
    const kept = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await setup({ db: flaky }).call(ask());
    kept.mockRestore();
    expect(res.status).toBe(200);
  });

  it('never puts the API key in a response or an error', async () => {
    const speaker = createElevenLabsSpeaker({
      apiKey: 'xi-secret-key-123',
      voiceId: VOICE,
      fetchFn: async () => new Response('nope', { status: 401 }),
    });
    const { call } = setup({ speaker: { ...speaker, texts: [] } });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(ask());
    const logged = spy.mock.calls.flat().join(' ');
    spy.mockRestore();
    expect(await res.text()).not.toContain('xi-secret-key-123');
    expect(logged).not.toContain('xi-secret-key-123');
  });
});

describe('createElevenLabsSpeaker', () => {
  it('sends the key only in a header, with the flash model and no audio effects', async () => {
    const fetchFn = vi.fn(async () => new Response(MP3, { status: 200 }));
    const speaker = createElevenLabsSpeaker({ apiKey: 'xi-key', voiceId: VOICE, fetchFn: fetchFn as unknown as typeof fetch });
    expect(await speaker.speak('Hello')).toEqual(MP3);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_64`);
    expect(url).not.toContain('xi-key');
    expect(new Headers(init.headers).get('xi-api-key')).toBe('xi-key');
    expect(JSON.parse(String(init.body))).toEqual({ text: 'Hello', model_id: 'eleven_flash_v2_5' });
  });

  it('throws SpeechUnavailableError for an error status, an empty answer and a network failure', async () => {
    const make = (fetchFn: () => Promise<Response>) => createElevenLabsSpeaker({ apiKey: 'k', voiceId: VOICE, fetchFn: fetchFn as unknown as typeof fetch });
    await expect(make(async () => new Response('', { status: 429 })).speak('x')).rejects.toBeInstanceOf(SpeechUnavailableError);
    await expect(make(async () => new Response(new Uint8Array(0), { status: 200 })).speak('x')).rejects.toBeInstanceOf(SpeechUnavailableError);
    await expect(
      make(async () => {
        throw new Error('network');
      }).speak('x'),
    ).rejects.toBeInstanceOf(SpeechUnavailableError);
  });
});
