// src/storage/preload.ts
// ---------------------------------------------------------
// Batches all frequently-read AsyncStorage keys into a single
// multiGet call, so hooks don't each cross the native bridge
// independently. Call preloadSettings() early (e.g. App.tsx)
// and hooks read from the cache synchronously.
// ---------------------------------------------------------

import AsyncStorage from "@react-native-async-storage/async-storage";
import { STORAGE_KEYS } from "./keys";

/** Keys that hooks read on mount. */
const PRELOAD_KEYS = [
  STORAGE_KEYS.FONT_SIZE,
  STORAGE_KEYS.READING_MODE,
  STORAGE_KEYS.INFINITE_SCROLL,
  STORAGE_KEYS.APP_BLOCKER_ENABLED,
  STORAGE_KEYS.BIBLE_VERSION,
  STORAGE_KEYS.INSTAGRAM_THEME,
  STORAGE_KEYS.AI_PROVIDER,
  STORAGE_KEYS.AI_ENABLED,
  STORAGE_KEYS.RESET_HOUR,
] as const;

const cache = new Map<string, string | null>();
let loaded = false;
let loadPromise: Promise<void> | null = null;

/** Read a key from the preloaded cache (returns null if not yet loaded). */
export function getCached(key: string): string | null {
  return cache.get(key) ?? null;
}

/** Whether the preload has completed. */
export function isPreloaded(): boolean {
  return loaded;
}

/** Batch-read all common keys. Safe to call multiple times. */
export function preloadSettings(): Promise<void> {
  if (loadPromise) return loadPromise;
  loadPromise = AsyncStorage.multiGet([...PRELOAD_KEYS]).then((results) => {
    for (const [key, value] of results) {
      cache.set(key, value);
    }
    loaded = true;
  }).catch(() => {
    loaded = true; // Don't block hooks on failure
  });
  return loadPromise;
}
