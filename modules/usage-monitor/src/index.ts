import { requireNativeModule } from "expo-modules-core";

export interface InstalledApp {
  packageName: string;
  label: string;
}

interface UsageMonitorNative {
  hasUsageStatsPermission(): boolean;
  openUsageStatsSettings(): void;
  canDrawOverlays(): boolean;
  openOverlaySettings(): void;
  startMonitoring(): void;
  stopMonitoring(): void;
  isMonitoring(): boolean;
  setReadingComplete(complete: boolean): void;
  getBlockedPackages(): string[];
  setBlockedPackages(packages: string[]): void;
  getPendingNavTarget(): string | null;
  getInstalledApps(): InstalledApp[];
  setResetHour(hour: number): void;
  getResetHour(): number;
}

let _mod: UsageMonitorNative | null = null;
let _resolved = false;

/**
 * Returns the native UsageMonitor module, or null if unavailable
 * (e.g. running in Expo Go or non-Android platform).
 */
export function getUsageMonitor(): UsageMonitorNative | null {
  if (_resolved) return _mod;
  _resolved = true;
  try {
    _mod = requireNativeModule<UsageMonitorNative>("UsageMonitor");
  } catch {
    _mod = null;
  }
  return _mod;
}
