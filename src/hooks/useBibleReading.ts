// src/hooks/useBibleReading.ts
// ─────────────────────────────────────────────────────────
// The ONLY bridge between React and the reading service.
// Components never import a repository directly.
// ─────────────────────────────────────────────────────────

import { useState, useEffect, useCallback } from "react";
import { Platform } from "react-native";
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
      const t0 = Date.now();
      setLoading(true);
      setError(null);
      try {
        const done = await service.isReadingCompleteToday(forceRefresh);
        console.log(`[PERF] useBibleReading isReadingCompleteToday (${Date.now() - t0}ms)`);
        setIsComplete(done);
        syncToNativeMonitor(done);

        const p = await service.getReadingPlan();
        console.log(`[PERF] useBibleReading getReadingPlan (${Date.now() - t0}ms)`);
        setPlan(p);

        const entry = await service.getTodayEntry();
        console.log(`[PERF] useBibleReading getTodayEntry (${Date.now() - t0}ms)`);
        setTodayEntry(entry);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
        console.log(`[PERF] useBibleReading check() total (${Date.now() - t0}ms)`);
      }
    },
    [service]
  );

  useEffect(() => {
    check(false);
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
