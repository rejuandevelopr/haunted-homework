import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, withSetting } from './settings';
import { createSafeStorage, loadSettings, saveSettings, type KeyValueStore } from './storage';

function mapStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

function throwing(name: string): KeyValueStore {
  const fail = (): never => {
    const e = new Error('blocked');
    e.name = name;
    throw e;
  };
  return { getItem: fail, setItem: fail };
}

describe('createSafeStorage', () => {
  it('reads and writes through the backing store', () => {
    const store = mapStore();
    const storage = createSafeStorage(() => store);
    expect(storage.get('a')).toBeNull();
    expect(storage.set('a', '1')).toBe(true);
    expect(store.data.get('a')).toBe('1');
    expect(createSafeStorage(() => store).get('a')).toBe('1');
  });

  it('falls back to memory when the store throws a SecurityError', () => {
    const storage = createSafeStorage(() => throwing('SecurityError'));
    expect(storage.get('a')).toBeNull();
    expect(storage.set('a', '1')).toBe(false);
    expect(storage.get('a')).toBe('1');
  });

  it('falls back to memory when getting the store itself throws', () => {
    const storage = createSafeStorage(() => {
      throw new Error('SecurityError');
    });
    expect(storage.set('a', '1')).toBe(false);
    expect(storage.get('a')).toBe('1');
  });

  it('falls back to memory on a quota error when saving', () => {
    const store: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        const e = new Error('full');
        e.name = 'QuotaExceededError';
        throw e;
      },
    };
    const storage = createSafeStorage(() => store);
    expect(storage.set('a', '1')).toBe(false);
    expect(storage.get('a')).toBe('1');
  });

  it('works with no store at all', () => {
    const storage = createSafeStorage(() => null);
    expect(storage.set('a', '1')).toBe(false);
    expect(storage.get('a')).toBe('1');
    expect(storage.get('b')).toBeNull();
  });
});

describe('loadSettings and saveSettings', () => {
  it('load gives the defaults when nothing was saved', () => {
    expect(loadSettings(createSafeStorage(() => mapStore()))).toEqual(DEFAULT_SETTINGS);
  });

  it('round trips through a working store', () => {
    const store = mapStore();
    const changed = withSetting(withSetting(DEFAULT_SETTINGS, 'sensitivity', 2.5), 'relaxed', true);
    expect(saveSettings(createSafeStorage(() => store), changed)).toBe(true);
    expect(loadSettings(createSafeStorage(() => store))).toEqual(changed);
  });

  it('round trips in one session when the store is blocked', () => {
    const storage = createSafeStorage(() => throwing('SecurityError'));
    const changed = withSetting(DEFAULT_SETTINGS, 'highContrast', true);
    expect(saveSettings(storage, changed)).toBe(false);
    expect(loadSettings(storage)).toEqual(changed);
  });
});
