// The game's sound (requirements 24.5 to 24.7): one Howl per cue and one looping night ambient track.
// Nothing plays before the first click or key press (`unlock`). The files are in `public/audio`, which Vite
// does not serve as its public dir here (that is the shared /assets folder), so they are imported as assets.
import { Howl, Howler } from 'howler';
import {
  AMBIENT_FILE,
  AMBIENT_VOLUME,
  CRACKLE_FILE,
  CRACKLE_VOLUME,
  CUE_PITCH_RANGE,
  CUE_VOLUME,
  LICENSED_VOICE,
  pitchFor,
  shouldCrackle,
  SOUND_CUES,
  SOUND_FILES,
  type SoundCue,
} from '../rules/soundCues';

const AUDIO_DIR = '../../public/audio/';
const URLS = import.meta.glob<string>('../../public/audio/*', { eager: true, query: '?url', import: 'default' });

function urlOf(file: string): string {
  const url = URLS[AUDIO_DIR + file];
  if (url === undefined) throw new Error(`Missing sound file: ${file}`);
  return url;
}

/** Clamps a volume to 0 to 1; anything that is not a number is silent. */
export function clampVolume(volume: number): number {
  return Number.isFinite(volume) ? Math.min(Math.max(volume, 0), 1) : 0;
}

export class AudioBus {
  private readonly cues = new Map<SoundCue, Howl>();
  private readonly ambient: Howl;
  /** The radio crackle under each narrator subtitle; null when a Licensed_Voice replaces it. */
  private readonly crackle: Howl | null;
  private started = false;

  /**
   * `volume` is the player's volume setting, 0 to 1. The files start loading now but nothing plays yet.
   * `licensedVoice` is the voice logged in ASSETS.md, or null; the crackle file only loads without one.
   */
  constructor(volume: number, licensedVoice: string | null = LICENSED_VOICE) {
    Howler.volume(clampVolume(volume));
    this.crackle = shouldCrackle(licensedVoice)
      ? new Howl({ src: [urlOf(CRACKLE_FILE)], volume: CRACKLE_VOLUME, preload: true })
      : null;
    for (const cue of SOUND_CUES) {
      this.cues.set(cue, new Howl({ src: [urlOf(SOUND_FILES[cue])], volume: CUE_VOLUME[cue], preload: true }));
    }
    this.ambient = new Howl({ src: [urlOf(AMBIENT_FILE)], volume: AMBIENT_VOLUME, loop: true, preload: true });
  }

  /**
   * Call from a click or key press. The first call starts the ambient loop; while the browser still holds the
   * audio context back it asks it to resume. Returns true once audio runs, so the caller can stop listening.
   */
  unlock(): boolean {
    if (!this.started) {
      this.started = true;
      this.ambient.play();
    }
    const ctx = Howler.ctx;
    if (ctx && ctx.state !== 'running') {
      ctx.resume().catch(() => undefined);
      return false;
    }
    return true;
  }

  /** Plays a cue once, at a slightly different pitch for cues with a pitch range. Silent until the first `unlock`. */
  play(cue: SoundCue): void {
    if (!this.started) return;
    const howl = this.cues.get(cue);
    if (howl === undefined) return;
    const id = howl.play();
    if (CUE_PITCH_RANGE[cue] !== undefined) howl.rate(pitchFor(cue, Math.random()), id);
  }

  /**
   * Call once each time a narrator subtitle line starts to show (requirement 25.12). Plays the soft radio
   * crackle, unless a Licensed_Voice is in use. Silent until the first `unlock`.
   */
  narratorLine(): void {
    if (!this.started || this.crackle === null) return;
    this.crackle.play();
  }

  /** The player's volume setting, 0 to 1, for every sound at once. */
  setVolume(volume: number): void {
    Howler.volume(clampVolume(volume));
  }
}
