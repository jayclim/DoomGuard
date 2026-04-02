// src/hooks/useInfiniteScroll.ts
// ---------------------------------------------------------
// Module-level listener pattern (same as useFontSize).
// Persists infinite scroll preference to AsyncStorage.
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { STORAGE_KEYS } from "../storage/keys";

type Listener = (enabled: boolean) => void;
const listeners = new Set<Listener>();

let currentEnabled = true; // Default: enabled
let loaded = false;

function notify(enabled: boolean) {
  currentEnabled = enabled;
  listeners.forEach((fn) => fn(enabled));
}

async function loadFromStorage(): Promise<void> {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.INFINITE_SCROLL);
    // Only override default if explicitly set to "false"
    if (raw === "false") currentEnabled = false;
    else if (raw === "true") currentEnabled = true;
    // If null (never set), keep default true
  } catch {
    // Non-fatal.
  }
  loaded = true;
}

export function useInfiniteScroll() {
  const [enabled, setEnabled] = useState(currentEnabled);

  useEffect(() => {
    loadFromStorage().then(() => setEnabled(currentEnabled));
    const listener: Listener = (e) => setEnabled(e);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const setInfiniteScroll = useCallback(async (e: boolean) => {
    await AsyncStorage.setItem(STORAGE_KEYS.INFINITE_SCROLL, e ? "true" : "false");
    notify(e);
  }, []);

  return { infiniteScroll: enabled, setInfiniteScroll };
}
