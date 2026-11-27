// Mortimer's live voice. Asks POST /api/tts for one line of the lesson and plays the MP3 it gets back. Nothing is
// loaded until the first line is asked for. `say` never waits: the clip is fetched in the background, and a line
// that arrives after a newer one was asked for is dropped. Any failure (no network, a limit, no key on the
// server) is swallowed: the subtitles carry on and the game is not told. The request carries ids only, never text.

/** One line to speak. The server builds the sentence from the lesson, so this holds no text. */
export interface VoiceLine {
  readonly questionId: string;
  readonly kind: 'question' | 'correct' | 'wrong';
  /** Only for `question`: the intro "First question.", "Next question." or "Final question.". Defaults to next. */
  readonly position?: 'first' | 'next' | 'final';
}

/** What the game needs from the voice. */
export interface GameVoice {
  /** Speaks a line. Returns at once; the line starts when its audio is ready. Stops the line before it. */
  say(line: VoiceLine): void;
  /** Stops the line that is playing, and drops one that is still loading. */
  stop(): void;
}

/** One playing clip. */
export interface VoicePlayer {
  stop(): void;
}

/** Starts playing the audio at `url` and calls `onEnd` when it ends or cannot play. Volume follows the master volume. */
export type PlayVoice = (url: string, onEnd: () => void) => VoicePlayer;

export interface VoiceOptions {
  /** The lesson the questions belong to: a bundled lesson name or a saved pack id. */
  readonly packId: string;
  /** The Voice switch in Settings. */
  readonly enabled: boolean;
  /** Plays a clip. Production passes the Howler player (`voicePlayer.ts`). */
  readonly play: PlayVoice;
  /** Defaults to the global `fetch`. */
  readonly fetchFn?: typeof fetch;
  /** Defaults to `Date.now`. */
  readonly now?: () => number;
  /** Defaults to `/api/tts`. */
  readonly endpoint?: string;
}

/** Most clips kept in memory. A run needs about 30. */
const MAX_CLIPS = 60;
/** After a failed request no new one is made for this long, so a limit or an outage is not hammered. */
const PAUSE_AFTER_FAILURE_MS = 30_000;
const MAX_PAUSE_MS = 600_000;

export class Voice implements GameVoice {
  private enabled: boolean;
  /** Clip addresses by line, oldest first. Only the right-answer line is shared, as its words never change. */
  private readonly clips = new Map<string, string>();
  private current: VoicePlayer | null = null;
  /** Counts lines asked for. A clip plays only if no later line (or stop) came while it loaded. */
  private ticket = 0;
  private pausedUntil = 0;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private readonly endpoint: string;

  constructor(private readonly options: VoiceOptions) {
    this.enabled = options.enabled;
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? Date.now;
    this.endpoint = options.endpoint ?? '/api/tts';
  }

  say(line: VoiceLine): void {
    this.stop();
    if (!this.enabled || this.now() < this.pausedUntil) return;
    const ticket = this.ticket;
    void this.load(line).then((url) => {
      if (url === null || ticket !== this.ticket || !this.enabled) return;
      try {
        this.current = this.options.play(url, () => {
          if (ticket === this.ticket) this.current = null;
        });
      } catch {
        this.current = null;
      }
    });
  }

  stop(): void {
    this.ticket += 1;
    this.current?.stop();
    this.current = null;
  }

  /** The Voice switch (Settings). Turning it off stops the line that is playing. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  /** Frees the clips held in memory. */
  dispose(): void {
    this.stop();
    for (const url of this.clips.values()) URL.revokeObjectURL(url);
    this.clips.clear();
  }

  private keyOf(line: VoiceLine): string {
    return line.kind === 'correct' ? 'correct' : `${line.kind}|${line.questionId}|${line.kind === 'question' ? (line.position ?? 'next') : ''}`;
  }

  /** The address of the clip for a line: from memory, or from the server. Null when there is none. */
  private async load(line: VoiceLine): Promise<string | null> {
    const key = this.keyOf(line);
    const kept = this.clips.get(key);
    if (kept !== undefined) return kept;
    try {
      const body: Record<string, string> = { packId: this.options.packId, questionId: line.questionId, kind: line.kind };
      if (line.kind === 'question' && line.position !== undefined) body.position = line.position;
      const response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        this.pause(Number(response.headers.get('retry-after')));
        return null;
      }
      const blob = await response.blob();
      if (blob.size === 0) return null;
      const url = URL.createObjectURL(blob);
      this.clips.set(key, url);
      if (this.clips.size > MAX_CLIPS) {
        const oldest = this.clips.keys().next().value;
        if (oldest !== undefined) {
          URL.revokeObjectURL(this.clips.get(oldest) ?? '');
          this.clips.delete(oldest);
        }
      }
      return url;
    } catch {
      this.pause(0);
      return null;
    }
  }

  private pause(retryAfterSeconds: number): void {
    const wanted = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : PAUSE_AFTER_FAILURE_MS;
    this.pausedUntil = this.now() + Math.min(Math.max(wanted, PAUSE_AFTER_FAILURE_MS), MAX_PAUSE_MS);
  }
}
