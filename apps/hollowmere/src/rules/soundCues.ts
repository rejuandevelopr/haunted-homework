// The sound cues of the game and the file each one plays (requirement 24.5). Pure data: Howler and the DOM
// stay in `audio/AudioBus.ts`, and `Game` only names a cue.

/** Every one shot sound the game plays. */
export const SOUND_CUES = [
  'shoot',
  'hit',
  'correct',
  'wrong',
  'waxLoss',
  'relight',
  'boneCollapse',
  'zoneComplete',
  'bossCrack',
  'victory',
] as const;

export type SoundCue = (typeof SOUND_CUES)[number];

/** The file of each cue in `apps/hollowmere/public/audio` (all logged in ASSETS.md). */
export const SOUND_FILES: Readonly<Record<SoundCue, string>> = {
  shoot: 'shoot-pop.ogg',
  hit: 'hit.ogg',
  correct: 'correct.ogg',
  wrong: 'wrong.ogg',
  waxLoss: 'wax-loss.ogg',
  relight: 'relight.ogg',
  boneCollapse: 'bone-collapse.ogg',
  zoneComplete: 'zone-complete.ogg',
  bossCrack: 'boss-crack.ogg',
  victory: 'victory.ogg',
};

/** The looping night ambient track, played quietly under everything else. */
export const AMBIENT_FILE = 'night-ambient.wav';

/**
 * Playback volume of each cue before the player's volume (0 to 1). Shots come often and should stay soft, so the
 * shot sits at about half the volume of the other cues (which run from 0.7 to 1).
 */
export const CUE_VOLUME: Readonly<Record<SoundCue, number>> = {
  shoot: 0.4,
  hit: 0.7,
  correct: 0.8,
  wrong: 0.8,
  waxLoss: 0.7,
  relight: 0.8,
  boneCollapse: 0.7,
  zoneComplete: 0.9,
  bossCrack: 0.9,
  victory: 1,
};

export const AMBIENT_VOLUME = 0.35;

/** Cues that play at a slightly different pitch every time, as a playback rate range (1 is the original). */
export const CUE_PITCH_RANGE: Readonly<Partial<Record<SoundCue, readonly [min: number, max: number]>>> = {
  shoot: [0.9, 1.1],
};

/**
 * The playback rate for one play of a cue. `random` is a number from 0 up to (not including) 1, such as
 * `Math.random()`. Cues without a range play at their original pitch (1).
 */
export function pitchFor(cue: SoundCue, random: number): number {
  const range = CUE_PITCH_RANGE[cue];
  if (range === undefined) return 1;
  const t = Math.min(Math.max(random, 0), 1);
  return range[0] + (range[1] - range[0]) * t;
}
