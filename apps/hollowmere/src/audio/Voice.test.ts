import { describe, expect, it, vi } from 'vitest';
import { Voice, type PlayVoice, type VoiceLine } from './Voice';

const MP3 = new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3]);
const QUESTION: VoiceLine = { questionId: 'q1', kind: 'question', position: 'first' };

/** Lets promises settle. The voice fetches and decodes in the background, so tests wait for it. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

function setup(options: { enabled?: boolean; responses?: (() => Response | Promise<Response>)[]; now?: () => number } = {}) {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const queue = [...(options.responses ?? [])];
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    const next = queue.shift();
    return next ? next() : new Response(MP3, { status: 200 });
  });
  const players: { url: string; stopped: boolean; end: () => void }[] = [];
  const play: PlayVoice = (url, onEnd) => {
    const player = { url, stopped: false, end: onEnd };
    players.push(player);
    return {
      stop: () => {
        player.stopped = true;
      },
    };
  };
  const voice = new Voice({
    packId: 'showcase-fractions',
    enabled: options.enabled ?? true,
    play,
    fetchFn: fetchFn as unknown as typeof fetch,
    ...(options.now ? { now: options.now } : {}),
  });
  return { voice, requests, players, fetchFn };
}

describe('Voice', () => {
  it('loads nothing until a line is spoken', async () => {
    const { fetchFn } = setup();
    await settle();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('asks the server with ids only, never text, and plays what comes back', async () => {
    const { voice, requests, players } = setup();
    voice.say(QUESTION);
    await settle();
    expect(requests).toEqual([
      { url: '/api/tts', body: { packId: 'showcase-fractions', questionId: 'q1', kind: 'question', position: 'first' } },
    ]);
    expect(players).toHaveLength(1);
    voice.say({ questionId: 'q1', kind: 'wrong' });
    await settle();
    expect(requests[1]?.body).toEqual({ packId: 'showcase-fractions', questionId: 'q1', kind: 'wrong' });
  });

  it('does not wait: say returns at once, before the clip has arrived', () => {
    const { voice, players } = setup({ responses: [() => new Promise<Response>(() => undefined)] });
    expect(voice.say(QUESTION)).toBeUndefined();
    expect(players).toHaveLength(0);
  });

  it('a new line stops the one before it', async () => {
    const { voice, players } = setup();
    voice.say(QUESTION);
    await settle();
    voice.say({ questionId: 'q1', kind: 'wrong' });
    expect(players[0]?.stopped).toBe(true);
    await settle();
    expect(players).toHaveLength(2);
    expect(players[1]?.stopped).toBe(false);
  });

  it('drops a clip that arrives after a newer line was asked for, so lines never overlap or play late', async () => {
    let release: (response: Response) => void = () => undefined;
    const slow = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const { voice, players } = setup({ responses: [() => slow] });
    voice.say(QUESTION);
    voice.say({ questionId: 'q2', kind: 'wrong' });
    await settle();
    release(new Response(MP3, { status: 200 }));
    await settle();
    // Only the newer line played.
    expect(players).toHaveLength(1);
  });

  it('keeps clips in memory: the same line is fetched once, and "That\'s right!" is shared by every question', async () => {
    const { voice, requests, players } = setup();
    voice.say(QUESTION);
    await settle();
    voice.say(QUESTION);
    await settle();
    voice.say({ questionId: 'q1', kind: 'correct' });
    await settle();
    voice.say({ questionId: 'q7', kind: 'correct' });
    await settle();
    expect(requests.map((request) => request.body.kind)).toEqual(['question', 'correct']);
    expect(players).toHaveLength(4);
  });

  it('the Voice switch off asks for nothing, and turning it off stops the line that is playing', async () => {
    const off = setup({ enabled: false });
    off.voice.say(QUESTION);
    await settle();
    expect(off.fetchFn).not.toHaveBeenCalled();

    const { voice, players } = setup();
    voice.say(QUESTION);
    await settle();
    voice.setEnabled(false);
    expect(players[0]?.stopped).toBe(true);
    voice.say(QUESTION);
    await settle();
    expect(players).toHaveLength(1);
    voice.setEnabled(true);
    voice.say(QUESTION);
    await settle();
    expect(players).toHaveLength(2);
  });

  it('stays silent and does not throw when the server refuses, fails or cannot be reached', async () => {
    const refused = setup({ responses: [() => new Response('{}', { status: 429 })] });
    refused.voice.say(QUESTION);
    await settle();
    expect(refused.players).toHaveLength(0);

    const offline = setup({
      responses: [
        () => {
          throw new Error('offline');
        },
      ],
    });
    offline.voice.say(QUESTION);
    await settle();
    expect(offline.players).toHaveLength(0);

    const empty = setup({ responses: [() => new Response(new Uint8Array(0), { status: 200 })] });
    empty.voice.say(QUESTION);
    await settle();
    expect(empty.players).toHaveLength(0);
  });

  it('stops asking for a while after a failure, then tries again', async () => {
    let time = 1_000;
    const { voice, fetchFn, players } = setup({ responses: [() => new Response('{}', { status: 503 })], now: () => time });
    voice.say(QUESTION);
    await settle();
    voice.say({ questionId: 'q2', kind: 'question' });
    await settle();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    time += 31_000;
    voice.say({ questionId: 'q2', kind: 'question' });
    await settle();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(players).toHaveLength(1);
  });

  it('stop drops a clip that is still loading', async () => {
    const { voice, players } = setup();
    voice.say(QUESTION);
    voice.stop();
    await settle();
    expect(players).toHaveLength(0);
  });
});
