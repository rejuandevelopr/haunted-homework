import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  parseSettings,
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  serializeSettings,
  withSetting,
  type Settings,
} from './settings';
import { createSafeStorage, loadSettings, saveSettings, type KeyValueStore } from './storage';

/** Valid settings: numbers in range and the two modes never both on. */
const arbSettings: fc.Arbitrary<Settings> = fc
  .record({
    sensitivity: fc.double({ min: SENSITIVITY_MIN, max: SENSITIVITY_MAX, noNaN: true }),
    highContrast: fc.boolean(),
    volume: fc.double({ min: 0, max: 1, noNaN: true }),
    subtitles: fc.boolean(),
    voice: fc.boolean(),
    relaxed: fc.boolean(),
    midnight: fc.boolean(),
  })
  .map((s) => (s.relaxed && s.midnight ? { ...s, midnight: false } : s));

function inRange(s: Settings): boolean {
  return (
    s.sensitivity >= SENSITIVITY_MIN &&
    s.sensitivity <= SENSITIVITY_MAX &&
    s.volume >= 0 &&
    s.volume <= 1 &&
    !(s.relaxed && s.midnight)
  );
}

function mapStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('settings properties', () => {
  // Feature: hollowmere-gameplay, Property 32: Settings survive a save and load
  // **Validates: Requirements 4.7, 24.7, 27.1, 31.1**
  it('parseSettings(serializeSettings(s)) equals s', () => {
    fc.assert(
      fc.property(arbSettings, (s) => {
        expect(parseSettings(serializeSettings(s))).toEqual(s);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 32: Settings survive a save and load
  // **Validates: Requirements 4.7, 24.7, 27.1, 31.1**
  it('saving to a store and loading again gives the same settings, with a working or a blocked store', () => {
    fc.assert(
      fc.property(arbSettings, fc.boolean(), (s, blocked) => {
        const store = mapStore();
        const storage = createSafeStorage(blocked ? () => null : () => store);
        saveSettings(storage, s);
        // A working store is read back through a fresh wrapper, so memory cannot answer for it.
        const reader = blocked ? storage : createSafeStorage(() => store);
        expect(loadSettings(reader)).toEqual(s);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: hollowmere-gameplay, Property 32: Settings survive a save and load
  // **Validates: Requirements 4.7, 24.7, 27.1, 31.1**
  it('parseSettings returns settings within range for any string', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json(), fc.constant(null)), (raw) => {
        expect(inRange(parseSettings(raw))).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 32: Settings survive a save and load
  // **Validates: Requirements 4.7, 24.7, 27.1, 31.1**
  it('parseSettings returns settings within range for any JSON object with odd field values', () => {
    const arbValue = fc.oneof(fc.double(), fc.integer(), fc.boolean(), fc.string(), fc.constant(null));
    const arbObject = fc.record(
      { sensitivity: arbValue, highContrast: arbValue, volume: arbValue, subtitles: arbValue, relaxed: arbValue, midnight: arbValue },
      { requiredKeys: [] },
    );
    fc.assert(
      fc.property(arbObject, (obj) => {
        expect(inRange(parseSettings(JSON.stringify(obj)))).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: hollowmere-gameplay, Property 32: Settings survive a save and load
  // **Validates: Requirements 4.7, 24.7, 27.1, 31.1**
  it('withSetting keeps relaxed and midnight from both being true and keeps numbers in range', () => {
    const arbChange = fc.oneof(
      fc.tuple(fc.constant('relaxed' as const), fc.boolean()),
      fc.tuple(fc.constant('midnight' as const), fc.boolean()),
      fc.tuple(fc.constant('sensitivity' as const), fc.double()),
      fc.tuple(fc.constant('volume' as const), fc.double()),
      fc.tuple(fc.constant('subtitles' as const), fc.boolean()),
      fc.tuple(fc.constant('highContrast' as const), fc.boolean()),
    );
    fc.assert(
      fc.property(arbSettings, fc.array(arbChange, { maxLength: 12 }), (start, changes) => {
        let s = start;
        for (const [key, value] of changes) {
          s = withSetting(s, key as keyof Settings, value as never);
          expect(inRange(s)).toBe(true);
        }
      }),
      { numRuns: 150 },
    );
  });
});
