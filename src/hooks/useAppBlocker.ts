// src/hooks/useAppBlocker.ts
// ---------------------------------------------------------
// Hook for the app-blocker feature (UsageStatsManager).
// Uses module-level listener pattern for cross-component sync.
// ---------------------------------------------------------

import { useState, useEffect, useCallback, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";
import { STORAGE_KEYS } from "../storage/keys";
import { getCached, isPreloaded, preloadSettings } from "../storage/preload";
import type { InstalledApp } from "../../modules/usage-monitor/src";

type Listener = () => void;

let enabled = false;
let hasPermission = false;
let hasOverlayPermission = false;
let blockedPackages: string[] = ["com.instagram.android"];
let loaded = false;
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((fn) => fn());
}

// Lazy-load the native module (Android only)
function getNativeModule() {
  if (Platform.OS !== "android") return null;
  try {
    return require("../../modules/usage-monitor/src").getUsageMonitor();
  } catch {
    return null;
  }
}

async function loadState() {
  if (loaded) return;
  loaded = true;
  const mod = getNativeModule();
  if (!mod) return;

  // Use preloaded cache instead of individual AsyncStorage read
  if (!isPreloaded()) await preloadSettings();
  const stored = getCached(STORAGE_KEYS.APP_BLOCKER_ENABLED);
  enabled = stored === "true";
  hasPermission = mod.hasUsageStatsPermission();
  try { hasOverlayPermission = mod.canDrawOverlays(); } catch {}

  // Load blocked packages from native
  try {
    const pkgs = mod.getBlockedPackages();
    if (pkgs && pkgs.length > 0) blockedPackages = pkgs;
  } catch {}

  // If enabled but lost permission, disable
  if (enabled && !hasPermission) {
    enabled = false;
    await AsyncStorage.setItem(STORAGE_KEYS.APP_BLOCKER_ENABLED, "false");
  }

  // If enabled and has permission, ensure service is running
  if (enabled && hasPermission) {
    if (!mod.isMonitoring()) {
      mod.startMonitoring();
    }
  }

  notify();
}

export function useAppBlocker() {
  const [, forceUpdate] = useState(0);

  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    loadState();
    const listener = () => forceUpdate((n) => n + 1);
    listeners.add(listener);

    // Re-check permission and restart service when user returns from background
    const sub = AppState.addEventListener("change", (nextState) => {
      if (appStateRef.current === "background" && nextState === "active") {
        const mod = getNativeModule();
        if (mod) {
          hasPermission = mod.hasUsageStatsPermission();
          try { hasOverlayPermission = mod.canDrawOverlays(); } catch {}
          // Restart monitoring service if it should be running but died
          if (enabled && hasPermission && !mod.isMonitoring()) {
            mod.startMonitoring();
          }
          notify();
        }
      }
      appStateRef.current = nextState;
    });

    return () => {
      listeners.delete(listener);
      sub.remove();
    };
  }, []);

  const checkPermission = useCallback((): boolean => {
    const mod = getNativeModule();
    if (!mod) return false;
    hasPermission = mod.hasUsageStatsPermission();
    try { hasOverlayPermission = mod.canDrawOverlays(); } catch {}
    notify();
    return hasPermission;
  }, []);

  const openPermissionSettings = useCallback(() => {
    const mod = getNativeModule();
    if (!mod) return;
    mod.openUsageStatsSettings();
  }, []);

  const openOverlaySettings = useCallback(() => {
    const mod = getNativeModule();
    if (!mod) return;
    mod.openOverlaySettings();
  }, []);

  const setEnabled = useCallback(async (value: boolean) => {
    const mod = getNativeModule();
    if (!mod) return;

    if (value && !hasPermission) {
      // Can't enable without permission
      return false;
    }

    enabled = value;
    await AsyncStorage.setItem(STORAGE_KEYS.APP_BLOCKER_ENABLED, value ? "true" : "false");

    if (value) {
      mod.startMonitoring();
    } else {
      mod.stopMonitoring();
    }

    notify();
    return true;
  }, []);

  /** Call when reading is marked complete/incomplete to sync native side */
  const syncReadingState = useCallback((complete: boolean) => {
    const mod = getNativeModule();
    if (!mod) return;
    mod.setReadingComplete(complete);
  }, []);

  /** Update the list of blocked packages (persists to native SharedPreferences) */
  const updateBlockedPackages = useCallback((packages: string[]) => {
    const mod = getNativeModule();
    if (!mod) return;
    // Always include Instagram
    const withIg = packages.includes("com.instagram.android")
      ? packages
      : ["com.instagram.android", ...packages];
    blockedPackages = withIg;
    mod.setBlockedPackages(withIg);
    notify();
  }, []);

  /** Check and consume pending navigation target (set by native overlay) */
  const consumePendingNavTarget = useCallback((): string | null => {
    const mod = getNativeModule();
    if (!mod) return null;
    try {
      return mod.getPendingNavTarget();
    } catch {
      return null;
    }
  }, []);

  /** Get list of installed launchable apps */
  const getInstalledApps = useCallback((): InstalledApp[] => {
    const mod = getNativeModule();
    if (!mod) return [];
    try {
      return mod.getInstalledApps();
    } catch {
      return [];
    }
  }, []);

  return {
    /** Whether the blocker feature is enabled */
    enabled,
    /** Whether usage stats permission is granted */
    hasPermission,
    /** Whether "display over other apps" permission is granted */
    hasOverlayPermission,
    /** Whether this feature is available (Android only) */
    available: Platform.OS === "android",
    /** Current list of blocked package names */
    blockedPackages,
    /** Re-check the permission (call after returning from settings) */
    checkPermission,
    /** Open Android's usage access settings page */
    openPermissionSettings,
    /** Open "display over other apps" settings page */
    openOverlaySettings,
    /** Enable or disable the blocker. Returns false if permission missing. */
    setEnabled,
    /** Sync reading completion to native service */
    syncReadingState,
    /** Update blocked packages list */
    updateBlockedPackages,
    /** Check and consume pending nav target from native overlay */
    consumePendingNavTarget,
    /** Get all installed launchable apps */
    getInstalledApps,
  };
}
