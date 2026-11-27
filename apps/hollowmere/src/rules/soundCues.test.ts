import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AMBIENT_FILE,
  AMBIENT_VOLUME,
  assetsLogLicensedVoice,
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
} from './soundCues';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const AUDIO_DIR = path.join(APP_DIR, 'public/audio');
const ASSETS_MD = readFileSync(path.resolve(APP_DIR, '../../ASSETS.md'), 'utf8');

describe('sound cues', () => {
  it('lists the ten cues the game plays', () => {
    expect([...SOUND_CUES].sort()).toEqual(
      ['boneCollapse', 'bossCrack', 'correct', 'hit', 'relight', 'shoot', 'victory', 'waxLoss', 'wrong', 'zoneComplete'].sort(),
    );
  });

  it('gives every cue its own file', () => {
    const files = SOUND_CUES.map((cue) => SOUND_FILES[cue]);
    expect(new Set(files).size).toBe(SOUND_CUES.length);
    for (const file of files) expect(file).toMatch(/^[a-z-]+\.ogg$/);
  });

  it('has a volume above 0 and at most 1 for every cue and for the ambient track', () => {
    for (const cue of SOUND_CUES) {
      expect(CUE_VOLUME[cue], cue).toBeGreaterThan(0);
      expect(CUE_VOLUME[cue], cue).toBeLessThanOrEqual(1);
    }
    expect(AMBIENT_VOLUME).toBeGreaterThan(0);
    expect(AMBIENT_VOLUME).toBeLessThan(CUE_VOLUME.shoot);
  });

  it('plays the shot at about half the volume of the other cues', () => {
    const others = SOUND_CUES.filter((cue) => cue !== 'shoot').map((cue) => CUE_VOLUME[cue]);
    const average = others.reduce((sum, volume) => sum + volume, 0) / others.length;
    expect(CUE_VOLUME.shoot / average).toBeGreaterThan(0.4);
    expect(CUE_VOLUME.shoot / average).toBeLessThan(0.6);
    expect(CUE_VOLUME.shoot).toBeLessThan(Math.min(...others));
  });

  it('uses the soft pop for the shot, not the old shoot.ogg', () => {
    expect(SOUND_FILES.shoot).toBe('shoot-pop.ogg');
    expect(existsSync(path.join(AUDIO_DIR, 'shoot.ogg'))).toBe(false);
  });

  it('varies only the shot pitch, from 0.9 to 1.1', () => {
    expect(Object.keys(CUE_PITCH_RANGE)).toEqual(['shoot']);
    expect(pitchFor('shoot', 0)).toBeCloseTo(0.9, 10);
    expect(pitchFor('shoot', 0.5)).toBeCloseTo(1, 10);
    expect(pitchFor('shoot', 1)).toBeCloseTo(1.1, 10);
    expect(pitchFor('shoot', 0.25)).toBeLessThan(pitchFor('shoot', 0.75));
    // Out of range input is clamped, so the pitch never leaves 0.9 to 1.1.
    expect(pitchFor('shoot', -3)).toBeCloseTo(0.9, 10);
    expect(pitchFor('shoot', 7)).toBeCloseTo(1.1, 10);
    for (const cue of SOUND_CUES.filter((c): c is Exclude<SoundCue, 'shoot'> => c !== 'shoot')) {
      expect(pitchFor(cue, 0.1), cue).toBe(1);
    }
  });

  it('keeps the radio crackle apart from the ten cues, soft and quieter than every one of them', () => {
    expect(SOUND_CUES.map((cue) => SOUND_FILES[cue])).not.toContain(CRACKLE_FILE);
    expect(CRACKLE_FILE).toBe('radio-crackle.ogg');
    expect(CRACKLE_VOLUME).toBeGreaterThan(0);
    expect(CRACKLE_VOLUME).toBeLessThan(Math.min(...SOUND_CUES.map((cue) => CUE_VOLUME[cue])));
  });

  it('crackles only when no Licensed_Voice is included (requirements 25.11, 25.12)', () => {
    expect(shouldCrackle(null)).toBe(true);
    expect(shouldCrackle('Some TTS')).toBe(false);
  });

  it('reads a Licensed_Voice from the "Narrator voice" section of ASSETS.md', () => {
    const table = '| Service | License |\n|---|---|\n';
    expect(assetsLogLicensedVoice('# Credits\n\n## Audio\n\n| a | b |\n|---|---|\n| x | y |\n')).toBe(false);
    expect(assetsLogLicensedVoice(`## Narrator voice\n\n${table}\n## Fonts\n`)).toBe(false);
    expect(assetsLogLicensedVoice(`## Narrator voice\n\n${table}| Acme TTS | CC0 |\n\n## Fonts\n`)).toBe(true);
    expect(assetsLogLicensedVoice(`## Audio\n\n${table}| Acme TTS | CC0 |\n`)).toBe(false);
    expect(assetsLogLicensedVoice(`## Narrator voice\r\n\r\n${table.replace(/\n/g, '\r\n')}| Acme | CC0 |\r\n`)).toBe(true);
  });

  it('keeps LICENSED_VOICE in step with ASSETS.md, and logs the crackle file there', () => {
    expect(assetsLogLicensedVoice(ASSETS_MD)).toBe(LICENSED_VOICE !== null);
    expect(LICENSED_VOICE).toContain('ElevenLabs');
    expect(shouldCrackle(LICENSED_VOICE)).toBe(false);
    expect(existsSync(path.join(AUDIO_DIR, CRACKLE_FILE))).toBe(true);
    expect(ASSETS_MD).toContain('`apps/hollowmere/public/audio/' + CRACKLE_FILE + '`');
  });

  it('has every file in public/audio and a row for it in ASSETS.md (requirement 24.9)', () => {
    for (const file of [...SOUND_CUES.map((cue) => SOUND_FILES[cue]), AMBIENT_FILE]) {
      expect(existsSync(path.join(AUDIO_DIR, file)), `${file} is in public/audio`).toBe(true);
      expect(ASSETS_MD, `${file} is logged in ASSETS.md`).toContain('`apps/hollowmere/public/audio/' + file + '`');
    }
  });
});
