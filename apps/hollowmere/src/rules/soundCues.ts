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
  shoot: 'shoot.ogg',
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

/** Playback volume of each cue before the player's volume (0 to 1). Shots come often, so they sit low. */
export const CUE_VOLUME: Readonly<Record<SoundCue, number>> = {
  shoot: 0.5,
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
