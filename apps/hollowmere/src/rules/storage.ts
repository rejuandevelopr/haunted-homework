// Safe key value storage: never throws, falls back to memory (requirement 4.7).
// Reaches the browser store only through `globalThis`, so this file stays free of DOM names.
import { DEFAULT_SETTINGS, parseSettings, serializeSettings, SETTINGS_KEY, type Settings } from './settings';

/** The part of `Storage` that the game uses. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SafeStorage {
  /** The saved text, or null. Never throws. */
  get(key: string): string | null;
  /** Saves the text. Returns true when the browser store took it, false when only memory holds it. Never throws. */
  set(key: string, value: string): boolean;
}

/** `localStorage`, or null when the browser refuses access (a `SecurityError` on some privacy settings). */
function browserStore(): KeyValueStore | null {
  try {
    return (globalThis as { localStorage?: KeyValueStore }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Wraps a store so that a `SecurityError`, a quota error or any other storage failure
 * never reaches the game. Values written in this session stay readable from memory.
 * @param getStore Returns the backing store, or null for memory only. Defaults to `localStorage`.
 */
export function createSafeStorage(getStore: () => KeyValueStore | null = browserStore): SafeStorage {
  const memory = new Map<string, string>();
  return {
    get(key) {
      const saved = memory.get(key);
      if (saved !== undefined) return saved;
      try {
        return getStore()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      memory.set(key, value);
      try {
        const store = getStore();
        if (store === null) return false;
        store.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Loads the saved settings, or the defaults. */
export function loadSettings(storage: SafeStorage): Settings {
  const raw = storage.get(SETTINGS_KEY);
  return raw === null ? DEFAULT_SETTINGS : parseSettings(raw);
}

/** Saves the settings. Returns true when the browser store took them. */
export function saveSettings(storage: SafeStorage, settings: Settings): boolean {
  return storage.set(SETTINGS_KEY, serializeSettings(settings));
}
