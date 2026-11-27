/**
 * The one door to ElevenLabs text to speech. The handler uses the small `Speaker` interface, so tests pass a fake
 * and never touch the network. The key is read once at start up and is only ever sent in the `xi-api-key`
 * header: it is not logged, not put in an error message and not returned to a caller.
 */

/** Turns a sentence into MP3 bytes. */
export interface Speaker {
  /** @throws SpeechUnavailableError when no audio could be made. */
  speak(text: string): Promise<Uint8Array<ArrayBuffer>>;
}

/** ElevenLabs refused, timed out or answered with something that is not audio. The message never holds the key. */
export class SpeechUnavailableError extends Error {}

/** The fast, low latency ElevenLabs model (about half price per character through the API). */
export const TTS_MODEL = 'eleven_flash_v2_5';
/** MP3, 44.1 kHz, 64 kbps: clear for one voice, and small to store. Allowed on every paid plan. */
export const TTS_OUTPUT_FORMAT = 'mp3_44100_64';
/** Give up on ElevenLabs after this long. */
export const TTS_TIMEOUT_MS = 12_000;
/** A clip is a sentence, so a bigger answer is not what we asked for. */
const MAX_AUDIO_BYTES = 2_000_000;

/** What `createElevenLabsSpeaker` needs. */
export interface SpeakerOptions {
  readonly apiKey: string;
  readonly voiceId: string;
  /** For tests. Defaults to the global `fetch`. */
  readonly fetchFn?: typeof fetch;
}

/**
 * @param options Key, voice id and an optional `fetch`.
 * @returns A `Speaker` that calls the ElevenLabs "Create speech" endpoint. No voice effects are asked for, so the
 *   audio is clean.
 */
export function createElevenLabsSpeaker(options: SpeakerOptions): Speaker {
  const fetchFn = options.fetchFn ?? fetch;
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(options.voiceId)}?output_format=${TTS_OUTPUT_FORMAT}`;
  return {
    async speak(text) {
      let response: Response;
      try {
        response = await fetchFn(url, {
          method: 'POST',
          headers: { 'xi-api-key': options.apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
          body: JSON.stringify({ text, model_id: TTS_MODEL }),
          signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
        });
      } catch {
        throw new SpeechUnavailableError('ElevenLabs could not be reached.');
      }
      if (!response.ok) throw new SpeechUnavailableError(`ElevenLabs answered ${response.status}.`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) throw new SpeechUnavailableError('ElevenLabs sent no usable audio.');
      return bytes;
    },
  };
}
