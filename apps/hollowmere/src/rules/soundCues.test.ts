import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AMBIENT_FILE, AMBIENT_VOLUME, CUE_VOLUME, SOUND_CUES, SOUND_FILES } from './soundCues';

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

  it('has every file in public/audio and a row for it in ASSETS.md (requirement 24.9)', () => {
    for (const file of [...SOUND_CUES.map((cue) => SOUND_FILES[cue]), AMBIENT_FILE]) {
      expect(existsSync(path.join(AUDIO_DIR, file)), `${file} is in public/audio`).toBe(true);
      expect(ASSETS_MD, `${file} is logged in ASSETS.md`).toContain('`apps/hollowmere/public/audio/' + file + '`');
    }
  });
});
