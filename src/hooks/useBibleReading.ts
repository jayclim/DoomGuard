// src/hooks/useBibleReading.ts
// ─────────────────────────────────────────────────────────
// The ONLY bridge between React and the reading service.
// Components never import a repository directly.
// ─────────────────────────────────────────────────────────

import { useState, useEffect, useCallback, useRef } from "react";
import { AppState, Platform } from "react-native";
import type { ReadingPlan, DayEntry } from "../domain/models";
import { getReadingService } from "../services/factory";

/** Sync reading completion to native AppMonitorService (Android only). */
function syncToNativeMonitor(complete: boolean) {
  if (Platform.OS !== "android") return;
  try {
    const { getUsageMonitor } = require("../../modules/usage-monitor/src");
    const mod = getUsageMonitor();
    if (mod) mod.setReadingComplete(complete);
  } catch {
    // Module not available — ignore
  }
}

interface UseBibleReadingResult {
  isComplete: boolean;
  plan: ReadingPlan | null;
  todayEntry: DayEntry | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
  markComplete: () => Promise<void>;
}

export function useBibleReading(): UseBibleReadingResult {
  const [isComplete, setIsComplete] = useState(false);
  const [plan, setPlan] = useState<ReadingPlan | null>(null);
  const [todayEntry, setTodayEntry] = useState<DayEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const service = getReadingService();

  const check = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const done = await service.isReadingCompleteToday(forceRefresh);
        setIsComplete(done);
        syncToNativeMonitor(done);

        const p = await service.getReadingPlan();
        setPlan(p);

        const entry = await service.getTodayEntry();
        setTodayEntry(entry);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    },
    [service]
  );

  useEffect(() => {
    check(false);
  }, [check]);

  // Re-check when app returns to foreground (handles date rollover).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check(true);
    });
    return () => sub.remove();
  }, [check]);

  const refresh = useCallback(() => check(true), [check]);

  const markComplete = useCallback(async () => {
    if (!todayEntry) return;
    await service.markDayComplete(todayEntry.day);
    setIsComplete(true);
    syncToNativeMonitor(true);
    // Refresh plan stats.
    const p = await service.getReadingPlan();
    setPlan(p);
  }, [service, todayEntry]);

  return { isComplete, plan, todayEntry, loading, error, refresh, markComplete };
}
