// src/hooks/useReadingMode.ts
// ---------------------------------------------------------
// Module-level listener pattern (same as useFontSize).
// Persists reading mode to AsyncStorage.
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ReadingMode } from "../domain/models";
import { STORAGE_KEYS } from "../storage/keys";
import { getCached, isPreloaded, preloadSettings } from "../storage/preload";

type Listener = (mode: ReadingMode) => void;
const listeners = new Set<Listener>();

let currentMode: ReadingMode = "on-track";
let loaded = false;

function notify(mode: ReadingMode) {
  currentMode = mode;
  listeners.forEach((fn) => fn(mode));
}

async function loadFromStorage(): Promise<void> {
  if (loaded) return;
  if (!isPreloaded()) await preloadSettings();
  const raw = getCached(STORAGE_KEYS.READING_MODE);
  if (raw === "on-track" || raw === "catching-up" || raw === "just-read") {
    currentMode = raw;
  }
  loaded = true;
}

export function useReadingMode() {
  const [mode, setModeState] = useState<ReadingMode>(currentMode);

  useEffect(() => {
    loadFromStorage().then(() => setModeState(currentMode));
    const listener: Listener = (m) => setModeState(m);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const setMode = useCallback(async (m: ReadingMode) => {
    await AsyncStorage.setItem(STORAGE_KEYS.READING_MODE, m);
    notify(m);
  }, []);

  return { mode, setMode };
}
