// src/hooks/usePlanData.ts
// ---------------------------------------------------------
// Combines reading plan data with live completion status.
// For catch-up mode, provides both original and catch-up plans.
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import type { DayEntry } from "../domain/models";
import {
  getActivePlan,
  getOriginalPlan,
  calculatePlanDay,
  computeOriginalProgress,
} from "../data/reading-plan";
import { getReadingService } from "../services/factory";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";

export interface PlanDayInfo {
  entry: DayEntry;
  isCompleted: boolean;
  isToday: boolean;
  isPast: boolean;
  isMissed: boolean;
}

export function usePlanData() {
  const [catchUpDays, setCatchUpDays] = useState<PlanDayInfo[]>([]);
  const [originalDays, setOriginalDays] = useState<PlanDayInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [completedCount, setCompletedCount] = useState(0);
  const [todayIndex, setTodayIndex] = useState(0);
  const [originalTodayIndex, setOriginalTodayIndex] = useState(0);
  const [displayTotal, setDisplayTotal] = useState(0);
  const [isCatchUpMode, setIsCatchUpMode] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const svc = getReadingService();
      const completedNums = await svc.getAllCompletedDayNumbers();
      const completedSet = new Set(completedNums);

      const repo = svc as LocalReadingRepository;
      const startDate = await repo.getStartDate();
      const config = await repo.getPlanConfig();
      const configTotal = config.originalTotalDays ?? config.totalDays;
      const catchUpMode = config.mode === "catching-up";
      setIsCatchUpMode(catchUpMode);

      if (catchUpMode && config.catchUpDays) {
        // ── Catch-up plan (active plan for daily reading) ──
        const catchUpPlan = getActivePlan();
        const catchUpTodayNum = startDate
          ? calculatePlanDay(startDate, new Date(), config.catchUpDays)
          : 1;

        const cuDays: PlanDayInfo[] = catchUpPlan.map((entry, idx) => {
          const dayNum = idx + 1;
          const isCompleted = completedSet.has(dayNum);
          const isToday = dayNum === catchUpTodayNum;
          const isPast = dayNum < catchUpTodayNum;
          return { entry, isCompleted, isToday, isPast, isMissed: isPast && !isCompleted };
        });
        setCatchUpDays(cuDays);
        setTodayIndex(Math.max(0, catchUpTodayNum - 1));

        // ── Original plan (for progress tracking) ──
        const origPlan = getOriginalPlan();
        // Compute total chapters read from startChapterIndex + completed catch-up days
        let chaptersRead = config.startChapterIndex;
        for (const dayNum of completedSet) {
          const entry = catchUpPlan[dayNum - 1];
          if (entry) chaptersRead += entry.chapters.length;
        }
        const origProgress = computeOriginalProgress(chaptersRead);

        const oDays: PlanDayInfo[] = origPlan.map((entry, idx) => {
          const dayNum = idx + 1;
          const isCompleted = dayNum <= origProgress;
          const isToday = dayNum === origProgress + 1;
          const isPast = dayNum < origProgress + 1;
          return { entry, isCompleted, isToday, isPast, isMissed: false };
        });
        setOriginalDays(oDays);
        setOriginalTodayIndex(Math.max(0, origProgress));
        setCompletedCount(origProgress);
        setDisplayTotal(configTotal);
      } else {
        // ── Non-catch-up: single plan ──
        const currentPlan = getActivePlan();
        const todayNum = startDate
          ? calculatePlanDay(startDate, new Date(), configTotal)
          : 1;

        const days: PlanDayInfo[] = currentPlan.map((entry, idx) => {
          const dayNum = idx + 1;
          const isCompleted = completedSet.has(dayNum);
          const isToday = dayNum === todayNum;
          const isPast = dayNum < todayNum;
          return { entry, isCompleted, isToday, isPast, isMissed: isPast && !isCompleted };
        });

        setCatchUpDays(days);
        setOriginalDays(days);
        setCompletedCount(completedNums.length);
        setTodayIndex(Math.max(0, todayNum - 1));
        setOriginalTodayIndex(Math.max(0, todayNum - 1));
        setDisplayTotal(configTotal);
      }
    } catch {
      // Non-fatal
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return {
    /** Catch-up plan days (or the single plan for non-catch-up modes). */
    planDays: catchUpDays,
    /** Original 365-day plan days (same as planDays for non-catch-up modes). */
    originalDays,
    loading,
    completedCount,
    todayIndex,
    originalTodayIndex,
    displayTotal,
    isCatchUpMode,
    refresh: load,
  };
}
