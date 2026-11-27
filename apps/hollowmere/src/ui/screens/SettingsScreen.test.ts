import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, withSetting } from '../../rules/settings';

const SCREENS_DIR = path.dirname(fileURLToPath(import.meta.url));

describe('SettingsScreen relaxed mode switch (requirement 27.1)', () => {
  // The node test environment has no DOM, so the screen's source is checked, like the other UI source tests.
  const code = readFileSync(path.join(SCREENS_DIR, 'SettingsScreen.ts'), 'utf8');

  it('has a "Relaxed mode" switch row that goes through the same onChange and withSetting as the other switches', () => {
    expect(code).toContain("type BooleanSettingKey = 'subtitles' | 'voice' | 'highContrast' | 'relaxed';");
    expect(code).toContain("switchRow('hlk-relaxed-label', 'Relaxed mode', 'relaxed')");
    expect(code).toContain('current = withSetting(current, key, !current[key]);');
    expect(code).toMatch(/panel\.append\([^)]*relaxedRow[^)]*\)/);
  });

  it('is off by default, and turning it on turns midnight mode off', () => {
    expect(DEFAULT_SETTINGS.relaxed).toBe(false);
    const on = withSetting({ ...DEFAULT_SETTINGS, midnight: true }, 'relaxed', true);
    expect(on.relaxed).toBe(true);
    expect(on.midnight).toBe(false);
  });
});
