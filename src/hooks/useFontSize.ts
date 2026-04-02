// src/hooks/useFontSize.ts
// ---------------------------------------------------------
// Shared font-size preference hook.
//
// Stores the user's choice ("small" | "medium" | "large") in
// AsyncStorage and exposes it app-wide via a module-level
// listener pattern (no React context needed).
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { STORAGE_KEYS } from "../storage/keys";
import { getCached, isPreloaded, preloadSettings } from "../storage/preload";

export type FontSizeOption = "small" | "medium" | "large";

const FONT_SIZES: Record<FontSizeOption, number> = {
  small: 15,
  medium: 17,
  large: 20,
};

type Listener = (option: FontSizeOption) => void;
const listeners = new Set<Listener>();

let currentOption: FontSizeOption = "medium";
let loaded = false;

function notify(option: FontSizeOption) {
  currentOption = option;
  listeners.forEach((fn) => fn(option));
}

async function loadFromStorage(): Promise<void> {
  if (loaded) return;
  // Use preloaded cache if available, otherwise fall back to direct read
  if (!isPreloaded()) await preloadSettings();
  const raw = getCached(STORAGE_KEYS.FONT_SIZE);
  if (raw === "small" || raw === "medium" || raw === "large") {
    currentOption = raw;
  }
  loaded = true;
}

export function useFontSize() {
  const [option, setOption] = useState<FontSizeOption>(currentOption);

  useEffect(() => {
    loadFromStorage().then(() => setOption(currentOption));
    const listener: Listener = (o) => setOption(o);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const setFontSize = useCallback(async (o: FontSizeOption) => {
    await AsyncStorage.setItem(STORAGE_KEYS.FONT_SIZE, o);
    notify(o);
  }, []);

  return {
    fontSizeOption: option,
    fontSize: FONT_SIZES[option],
    setFontSize,
  };
}
