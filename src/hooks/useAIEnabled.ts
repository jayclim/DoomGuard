// src/hooks/useAIEnabled.ts
// ---------------------------------------------------------
// Global gate for all AI features (chat, commentary, etc.).
// Module-level listener pattern (same as useReadingMode).
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { STORAGE_KEYS } from "../storage/keys";
import { getCached, isPreloaded, preloadSettings } from "../storage/preload";

type Listener = (enabled: boolean) => void;
const listeners = new Set<Listener>();

let currentEnabled = false;
let loaded = false;

function notify(enabled: boolean) {
  currentEnabled = enabled;
  listeners.forEach((fn) => fn(enabled));
}

async function loadFromStorage(): Promise<void> {
  if (loaded) return;
  if (!isPreloaded()) await preloadSettings();
  const raw = getCached(STORAGE_KEYS.AI_ENABLED);
  currentEnabled = raw === "true";
  loaded = true;
}

export function useAIEnabled() {
  const [aiEnabled, setEnabledState] = useState(currentEnabled);

  useEffect(() => {
    loadFromStorage().then(() => setEnabledState(currentEnabled));
    const listener: Listener = (e) => setEnabledState(e);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const setAIEnabled = useCallback(async (enabled: boolean) => {
    await AsyncStorage.setItem(STORAGE_KEYS.AI_ENABLED, String(enabled));
    notify(enabled);
  }, []);

  return { aiEnabled, setAIEnabled };
}
